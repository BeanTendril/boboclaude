package app.tasmeer.multi

import android.app.NotificationChannel
import android.app.NotificationManager
import android.content.Context
import com.google.firebase.FirebaseApp
import com.google.firebase.messaging.FirebaseMessaging

/** Notifications from the PC through Firebase (Dec 27, 2026). Without google-services.json in the build all of this does nothing. */
object Notify {
    fun on(context: Context) = FirebaseApp.getApps(context).isNotEmpty()

    fun channel(context: Context) = context.getSystemService(NotificationManager::class.java)
        .createNotificationChannel(NotificationChannel("chats", context.getString(R.string.notify_channel), NotificationManager.IMPORTANCE_HIGH))

    fun token(context: Context, then: (String) -> Unit) {
        if (on(context)) FirebaseMessaging.getInstance().token.addOnSuccessListener(then)
    }

    fun forget(context: Context) {
        if (on(context)) FirebaseMessaging.getInstance().deleteToken()
    }

    fun clear(context: Context) = context.getSystemService(NotificationManager::class.java).cancelAll()
}
