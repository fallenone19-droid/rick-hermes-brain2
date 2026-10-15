package com.michaelhall.rick

import android.app.job.JobInfo
import android.app.job.JobParameters
import android.app.job.JobScheduler
import android.app.job.JobService
import android.content.ComponentName
import android.content.Context

/** Backup for the watcher: Android runs this about every 15 minutes even if the watcher was stopped, and after a restart. */
class PollJobService : JobService() {
    override fun onStartJob(params: JobParameters?): Boolean {
        Thread {
            try {
                AlertPoller.pollOnce(this, "job")
            } catch (error: Throwable) {
                CrashReporter.handled(this, "backup check", error)
            } finally {
                jobFinished(params, false)
            }
        }.start()
        return true
    }

    override fun onStopJob(params: JobParameters?): Boolean = true

    companion object {
        private const val JOB_ID = 4101

        fun schedule(context: Context) {
            try {
                val scheduler = context.getSystemService(JobScheduler::class.java)
                if (scheduler.getPendingJob(JOB_ID) != null) return
                val job = JobInfo.Builder(JOB_ID, ComponentName(context, PollJobService::class.java))
                    .setPeriodic(15 * 60 * 1000L)
                    .setRequiredNetworkType(JobInfo.NETWORK_TYPE_ANY)
                    .setPersisted(true)
                    .build()
                scheduler.schedule(job)
            } catch (error: Throwable) {
                CrashReporter.handled(context, "schedule the backup check", error)
            }
        }
    }
}
