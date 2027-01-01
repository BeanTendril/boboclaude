package app.tasmeer.multi.data

import android.app.ActivityManager
import android.app.PendingIntent
import android.app.job.JobInfo
import android.app.job.JobParameters
import android.app.job.JobScheduler
import android.app.job.JobService
import android.content.BroadcastReceiver
import android.content.ComponentName
import android.content.Context
import android.content.Intent
import android.content.pm.PackageInfo
import android.content.pm.PackageInstaller
import android.content.pm.PackageManager
import android.content.pm.Signature
import android.net.ConnectivityManager
import android.os.Build
import android.os.SystemClock
import androidx.core.content.IntentCompat
import androidx.core.content.edit
import app.tasmeer.multi.App
import app.tasmeer.multi.BuildConfig
import app.tasmeer.multi.core.Update
import java.io.File
import java.io.IOException
import java.security.MessageDigest
import java.util.concurrent.TimeUnit
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.launch
import kotlinx.coroutines.sync.Mutex
import kotlinx.coroutines.sync.withLock
import kotlinx.coroutines.withContext
import okhttp3.OkHttpClient
import okhttp3.Request
import okhttp3.Response

enum class UpdateStep { Idle, Checking, Current, Found, Loading, Ready, Allow, Installing, Failed }
data class UpdateState(val step: UpdateStep = UpdateStep.Idle, val version: String = "", val size: Long = 0, /** the last check by hand got no answer */ val missed: Boolean = false)

/** The app's own updates from GitHub (Jan 1, 2027): look, download, check, and hand the file to Android's installer. */
class Updater(private val context: Context) {
    /** Not "is it a debug build": a shrunk debug build says no to that, and is still signed with another key. */
    val on = BuildConfig.BUILD_TYPE == "release"

    private val _state = MutableStateFlow(UpdateState())
    val state: StateFlow<UpdateState> = _state

    private val scope = CoroutineScope(SupervisorJob() + Dispatchers.Main.immediate)
    private val one = Mutex()
    private val http = OkHttpClient.Builder().connectTimeout(10, TimeUnit.SECONDS).followRedirects(false).followSslRedirects(false).build()
    private val folder = File(context.cacheDir, "update")
    private val kept = context.getSharedPreferences("update", Context.MODE_PRIVATE)
    private val jobs = context.getSystemService(JobScheduler::class.java)
    private var found: Update.Apk? = null
    private var checkedAt = 0L
    private var front = false
    @Volatile private var session = -1

    private fun step(s: UpdateStep, missed: Boolean = false) { _state.value = UpdateState(s, found?.version.orEmpty(), found?.size ?: 0, missed) }

    // ---- what the person and the screen do ----

    fun opened() {
        front = true
        if (!on) return
        jobs.cancel(JOB)
        if (_state.value.step == UpdateStep.Allow && canInstall()) return update()
        scope.launch { one.withLock { if (checkedAt == 0L || SystemClock.elapsedRealtime() - checkedAt >= EVERY) look(false) } }
    }

    /** An update closes the app. So it waits until the person has been away for a while: a picked photo or a look at another app is not that. */
    fun left() {
        front = false
        if (on && found?.let(::canBeSilent) == true)
            jobs.schedule(JobInfo.Builder(JOB, ComponentName(context, UpdateJob::class.java)).setMinimumLatency(AWAY).setRequiredNetworkType(JobInfo.NETWORK_TYPE_ANY).build())
    }

    fun check() {
        if (!on || _state.value.step in BUSY) return
        step(UpdateStep.Checking)
        scope.launch { one.withLock { look(true) } }
    }

    fun update() {
        if (!on || found == null || _state.value.step in BUSY) return
        if (!canInstall()) return step(UpdateStep.Allow)
        step(UpdateStep.Loading)
        scope.launch {
            one.withLock {
                val apk = found ?: return@withLock // a check that was under way may have changed it
                step(UpdateStep.Loading)
                try { if (good(apk) || load(apk)) install(apk) else step(UpdateStep.Failed) } catch (_: IOException) { step(UpdateStep.Failed) }
            }
        }
    }

    /** From [UpdateJob], maybe in a new process that knows nothing yet. */
    fun whileAway(done: () -> Unit) {
        scope.launch {
            one.withLock {
                if (on && !front && found == null) look(false)
                val apk = found
                if (apk != null && _state.value.step == UpdateStep.Ready && canBeSilent(apk) && good(apk) && !front && !onTop()) install(apk)
            }
            done()
        }
    }

    // ---- looking and downloading ----

    /** By itself it says nothing when it fails, and leaves what was known before. */
    private suspend fun look(byHand: Boolean) {
        val apk = try {
            withContext(Dispatchers.IO) { Update.pick(fetch(Update.LATEST) { it.peekBody(1_000_000).string() }, BuildConfig.VERSION_NAME) }
        } catch (_: IOException) { return noAnswer(byHand) } catch (_: IllegalArgumentException) { return noAnswer(byHand) }
        checkedAt = SystemClock.elapsedRealtime()
        found = apk
        withContext(Dispatchers.IO) { folder.listFiles()?.forEach { if (apk == null || it != file(apk)) it.delete() } }
        if (apk == null) return step(UpdateStep.Current)
        // a file that is not ours stays that way: without this it would be downloaded again at every check
        if (!byHand && kept.getString("refused", "") == apk.sha256) { found = null; return step(UpdateStep.Idle) }
        if (good(apk)) return step(UpdateStep.Ready)
        if (context.getSystemService(ConnectivityManager::class.java).isActiveNetworkMetered) return step(UpdateStep.Found)
        try {
            if (load(apk)) step(UpdateStep.Ready) else if (byHand) step(UpdateStep.Failed) else { found = null; step(UpdateStep.Idle) }
        } catch (_: IOException) { step(UpdateStep.Found) }
    }

    /** An update that was there before the check stays on offer. */
    private suspend fun noAnswer(byHand: Boolean) {
        if (byHand) step(found?.let { if (good(it)) UpdateStep.Ready else UpdateStep.Found } ?: UpdateStep.Idle, missed = true)
    }

    private fun file(apk: Update.Apk) = File(folder, apk.sha256 + ".apk")

    private fun <T> fetch(url: String, hops: Int = 4, read: (Response) -> T): T {
        if (!Update.mayFetch(url)) throw IOException("not a place of GitHub")
        return http.newCall(Request.Builder().url(url).header("User-Agent", "bobo-claude-updater").build()).execute().use { r ->
            if (r.isRedirect && hops > 0) fetch(r.header("Location")?.let { r.request.url.resolve(it) }?.toString().orEmpty(), hops - 1, read)
            else if (r.code == 200) read(r) else throw IOException("HTTP ${r.code}")
        }
    }

    /** false: it came whole, and is not a newer one of this app. */
    private suspend fun load(apk: Update.Apk): Boolean = withContext(Dispatchers.IO) {
        folder.mkdirs()
        val part = File(folder, "part")
        try {
            fetch(apk.url) { r ->
                part.outputStream().use { out ->
                    val from = r.body.byteStream(); val buf = ByteArray(64 * 1024); var n = 0L
                    while (true) { val k = from.read(buf); if (k < 0) break; n += k; if (n > apk.size) throw IOException("too long"); out.write(buf, 0, k) }
                }
            }
            if (!whole(part, apk)) throw IOException("not the file GitHub named")
            if (!ours(part)) { kept.edit { putString("refused", apk.sha256) }; return@withContext false }
            if (!part.renameTo(file(apk))) throw IOException("not kept")
            true
        } finally { part.delete() }
    }

    private suspend fun good(apk: Update.Apk) = withContext(Dispatchers.IO) {
        val f = file(apk)
        try { f.isFile && whole(f, apk) && ours(f) } catch (_: IOException) { false } // Android may empty the cache at any time
    }

    private fun whole(f: File, apk: Update.Apk): Boolean {
        if (f.length() != apk.size) return false
        val sum = MessageDigest.getInstance("SHA-256")
        f.inputStream().use { s -> val buf = ByteArray(64 * 1024); while (true) { val k = s.read(buf); if (k < 0) break; sum.update(buf, 0, k) } }
        return sum.digest().joinToString("") { "%02x".format(it) } == apk.sha256
    }

    /** This app, a higher number, the same key. Android asks for the last two as well; here it is known before anything is offered. */
    private fun ours(f: File): Boolean {
        val its = context.packageManager.getPackageArchiveInfo(f.path, SIGNED) ?: return false
        val mine = context.packageManager.getPackageInfo(context.packageName, SIGNED)
        val key = signers(mine)
        return its.packageName == context.packageName && its.longVersionCode > mine.longVersionCode && key.isNotEmpty() && signers(its) == key
    }

    @Suppress("DEPRECATION") // the newer signingInfo can be empty for a file on older Androids, and then no update would ever pass
    private fun signers(p: PackageInfo): Set<Signature> = p.signatures.orEmpty().toSet()

    // ---- installing ----

    private fun canInstall() = context.packageManager.canRequestPackageInstalls()
    private fun canBeSilent(apk: Update.Apk) = Build.VERSION.SDK_INT >= 31 && canInstall() && kept.getString("asks", "") != apk.sha256

    /** A page or a file of ours may be open in another process, or over the chat. */
    private fun onTop() = context.getSystemService(ActivityManager::class.java).runningAppProcesses.orEmpty()
        .any { it.importance <= ActivityManager.RunningAppProcessInfo.IMPORTANCE_FOREGROUND }

    private suspend fun install(apk: Update.Apk) {
        step(UpdateStep.Installing)
        try {
            withContext(Dispatchers.IO) {
                val installer = context.packageManager.packageInstaller
                installer.mySessions.forEach { s -> runCatching { installer.abandonSession(s.sessionId) } } // left over from a try that never ended
                val params = PackageInstaller.SessionParams(PackageInstaller.SessionParams.MODE_FULL_INSTALL)
                params.setAppPackageName(context.packageName); params.setSize(apk.size)
                if (Build.VERSION.SDK_INT >= 31) params.setRequireUserAction(PackageInstaller.SessionParams.USER_ACTION_NOT_REQUIRED)
                val id = installer.createSession(params); session = id
                installer.openSession(id).use { session ->
                    session.openWrite("app.apk", 0, apk.size).use { out -> file(apk).inputStream().use { it.copyTo(out) }; session.fsync(out) }
                    // Android writes its answer into the intent, so it must be mutable; it names our own receiver, which nobody else can call
                    val flags = PendingIntent.FLAG_UPDATE_CURRENT or if (Build.VERSION.SDK_INT >= 31) PendingIntent.FLAG_MUTABLE else 0
                    session.commit(PendingIntent.getBroadcast(context, id, Intent(context, UpdateAnswer::class.java), flags).intentSender)
                }
            }
        } catch (e: CancellationException) { throw e } catch (_: Exception) { step(UpdateStep.Failed) }
    }

    /** After a success this process is gone, so there is nothing to do for it here. */
    fun answered(answer: Intent) {
        if (answer.getIntExtra(PackageInstaller.EXTRA_SESSION_ID, -2) != session) return // of an older try
        when (answer.getIntExtra(PackageInstaller.EXTRA_STATUS, PackageInstaller.STATUS_FAILURE)) {
            PackageInstaller.STATUS_SUCCESS -> Unit
            PackageInstaller.STATUS_PENDING_USER_ACTION -> {
                val ask = IntentCompat.getParcelableExtra(answer, Intent.EXTRA_INTENT, Intent::class.java)
                step(UpdateStep.Ready) // the control is there again when the person leaves Android's question without an answer
                if (front && ask != null) runCatching { context.startActivity(ask.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)) }.onFailure { step(UpdateStep.Failed) }
                else found?.let { kept.edit { putString("asks", it.sha256) } } // nobody is looking: wait for a tap, and do not try this one alone again
            }
            PackageInstaller.STATUS_FAILURE_ABORTED -> step(UpdateStep.Ready) // the person said no
            else -> step(UpdateStep.Failed)
        }
    }

    private companion object {
        const val JOB = 1
        const val EVERY = 3 * 60 * 60_000L
        const val AWAY = 10 * 60_000L
        val BUSY = setOf(UpdateStep.Checking, UpdateStep.Loading, UpdateStep.Installing)
        @Suppress("DEPRECATION") const val SIGNED = PackageManager.GET_SIGNATURES
    }
}

class UpdateAnswer : BroadcastReceiver() {
    override fun onReceive(context: Context, intent: Intent) = (context.applicationContext as App).updater.answered(intent)
}

class UpdateJob : JobService() {
    override fun onStartJob(params: JobParameters): Boolean { (application as App).updater.whileAway { jobFinished(params, false) }; return true }
    override fun onStopJob(params: JobParameters) = false
}
