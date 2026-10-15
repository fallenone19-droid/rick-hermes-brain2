package com.michaelhall.rick

import android.app.Application

class RickApplication : Application() {
    override fun onCreate() {
        super.onCreate()
        CrashReporter.install(this)
    }
}
