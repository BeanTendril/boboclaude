package app.tasmeer.multi

import android.app.Application
import app.tasmeer.multi.data.Repo

class App : Application() {
    /** Made on first use: the preview of a page runs in a process of its own, which must have no connection. */
    val repo by lazy { Repo(this) }

    override fun onCreate() { super.onCreate(); Notify.channel(this); if (getProcessName() == packageName) Notify.start(this) }
}
