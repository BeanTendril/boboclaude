package app.tasmeer.multi

import android.app.NotificationChannel
import android.app.NotificationManager
import android.content.Context
import android.util.Base64
import androidx.core.content.edit
import app.tasmeer.multi.core.PushApp
import app.tasmeer.multi.core.Wire
import com.google.firebase.FirebaseApp
import com.google.firebase.FirebaseOptions
import com.google.firebase.messaging.FirebaseMessaging
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import javax.crypto.Cipher
import javax.crypto.SecretKeyFactory
import javax.crypto.spec.GCMParameterSpec
import javax.crypto.spec.PBEKeySpec
import javax.crypto.spec.SecretKeySpec

/** Notifications from the PC through Firebase (Dec 27, 2026). Which project, the PC says (Dec 29, 2026), or google-services.json in the build; with neither all of this does nothing. */
object Notify {
    private val _ready = MutableStateFlow(false)
    /** there is a project: the phone may be asked for the permission */
    val ready: StateFlow<Boolean> = _ready

    fun on(context: Context) = FirebaseApp.getApps(context).isNotEmpty()

    private fun kept(context: Context) = context.getSharedPreferences("push", Context.MODE_PRIVATE)

    /** At the start of the process, also when only a notification woke it: the project the PC gave last time. */
    fun start(context: Context) {
        val k = kept(context)
        k.getString("appId", null)?.let { put(context, PushApp(it, k.getString("apiKey", "")!!, k.getString("projectId", "")!!, k.getString("senderId", "")!!)) }
        _ready.value = on(context)
    }

    fun use(context: Context, a: PushApp) {
        kept(context).edit { putString("appId", a.appId); putString("apiKey", a.apiKey); putString("projectId", a.projectId); putString("senderId", a.senderId) }
        put(context, a)
        _ready.value = true
    }

    /** The maker's own project, locked with a password, so every released app can have it (Jan 1, 2027). Salt, IV, then AES-GCM.
     *  shortcut: a short password can be guessed from the app; only the values every Firebase app carries may be in here, never the PC's service key. */
    private const val OWN = "g+saah66pCr6XsJXSYC5NN6MduXAz5gANQsYTIxM0S4qZDbIBfbd4dlT8C+JuHaP1eGLYYrm8J461AIZBypCrhS4ufKg766GoDPmd2gfTmuU65JFT1Nfy0utULgTttBumyErHiJZncYiQaa9X4OuXG1FfqsTKmgcgvqnHyWSTv8lPrL2ive67ip/32dZ6OmKorTHRlb8ulngKTJT9OyX5jd4d+Dzn0Lyca1Nw9uuuaLa8xmaanpFw14TKNA9ZSRLW+Sr40/AOMhSIHHG"

    /** false: not the password */
    fun unlock(context: Context, password: String): Boolean = runCatching {
        val b = Base64.decode(OWN, Base64.DEFAULT)
        val key = SecretKeyFactory.getInstance("PBKDF2WithHmacSHA256").generateSecret(PBEKeySpec(password.toCharArray(), b.copyOf(16), 200_000, 256)).encoded
        val open = Cipher.getInstance("AES/GCM/NoPadding").apply { init(Cipher.DECRYPT_MODE, SecretKeySpec(key, "AES"), GCMParameterSpec(128, b, 16, 12)) }
        use(context, Wire.decodeFromString<PushApp>(open.doFinal(b, 28, b.size - 28).decodeToString()))
    }.isSuccess

    private fun put(context: Context, a: PushApp) {
        val o = FirebaseOptions.Builder().setApplicationId(a.appId).setApiKey(a.apiKey).setProjectId(a.projectId).setGcmSenderId(a.senderId).build()
        val now = FirebaseApp.getApps(context).find { it.name == FirebaseApp.DEFAULT_APP_NAME }
        if (now?.options?.applicationId == a.appId) return
        now?.delete() // another PC, with another project
        FirebaseApp.initializeApp(context, o)
    }

    fun channel(context: Context) = context.getSystemService(NotificationManager::class.java)
        .createNotificationChannel(NotificationChannel("chats", context.getString(R.string.notify_channel), NotificationManager.IMPORTANCE_HIGH))

    fun token(context: Context, then: (String) -> Unit) {
        if (on(context)) FirebaseMessaging.getInstance().token.addOnSuccessListener(then)
    }

    fun forget(context: Context) {
        if (on(context)) FirebaseMessaging.getInstance().deleteToken()
        kept(context).edit { clear() }
    }

    fun clear(context: Context) = context.getSystemService(NotificationManager::class.java).cancelAll()
}
