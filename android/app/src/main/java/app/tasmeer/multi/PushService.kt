package app.tasmeer.multi

import com.google.firebase.messaging.FirebaseMessagingService

/** Google may give the phone a new address at any time, also while the app is closed: the PC has to hear of it (Dec 27, 2026). */
class PushService : FirebaseMessagingService() {
    override fun onNewToken(token: String) = (application as App).repo.tokenChanged(token)
}
