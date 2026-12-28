package com.allemailmanager.sync

import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.content.Context
import android.content.Intent
import androidx.core.app.NotificationCompat
import androidx.work.*
import com.allemailmanager.ui.MainActivity
import com.google.firebase.messaging.FirebaseMessagingService
import com.google.firebase.messaging.RemoteMessage
import okhttp3.OkHttpClient
import okhttp3.Request
import java.util.concurrent.TimeUnit

object NotificationChannels {
    const val CHANNEL_EMAILS = "new_emails_channel"
    const val GROUP_KEY_EMAILS = "com.allemailmanager.EMAIL_GROUP"

    fun ensureCreated(context: Context) {
        val mgr = context.getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager
        val channel = NotificationChannel(
            CHANNEL_EMAILS,
            "Incoming Emails & Alerts",
            NotificationManager.IMPORTANCE_HIGH
        ).apply {
            description = "Real-time notifications for Gmail, Outlook, and IMAP accounts"
            enableVibration(true)
        }
        mgr.createNotificationChannel(channel)
    }

    fun showEmailNotification(
        context: Context,
        accountId: String,
        accountEmail: String,
        emailId: String,
        senderName: String,
        subject: String,
        preview: String,
        privacyMode: Boolean
    ) {
        ensureCreated(context)
        val intent = Intent(context, MainActivity::class.java).apply {
            flags = Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_CLEAR_TOP
            putExtra("extra_account_id", accountId)
            putExtra("extra_email_id", emailId)
        }
        val pendingIntent = PendingIntent.getActivity(
            context,
            emailId.hashCode(),
            intent,
            PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
        )

        val title = if (privacyMode) "New Email · $accountEmail" else "$senderName ($accountEmail)"
        val body = if (privacyMode) "Open All Email Manager to view message" else "$subject — $preview"

        val notification = NotificationCompat.Builder(context, CHANNEL_EMAILS)
            .setSmallIcon(android.R.drawable.ic_dialog_email)
            .setContentTitle(title)
            .setContentText(body)
            .setGroup(GROUP_KEY_EMAILS)
            .setAutoCancel(true)
            .setContentIntent(pendingIntent)
            .build()

        val mgr = context.getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager
        mgr.notify(emailId.hashCode(), notification)
    }
}

class FcmMessagingService : FirebaseMessagingService() {
    override fun onMessageReceived(message: RemoteMessage) {
        val data = message.data
        val accountId = data["accountId"] ?: return
        val emailId = data["emailId"] ?: return
        val accountEmail = data["accountEmail"] ?: "Email Account"
        val senderName = data["senderName"] ?: "New Message"
        val subject = data["subject"] ?: "(No Subject)"
        val preview = data["preview"] ?: ""
        val privacyMode = data["privacyMode"] == "true"

        NotificationChannels.showEmailNotification(
            context = applicationContext,
            accountId = accountId,
            accountEmail = accountEmail,
            emailId = emailId,
            senderName = senderName,
            subject = subject,
            preview = preview,
            privacyMode = privacyMode
        )
    }
}

class EmailSyncWorker(
    appContext: Context,
    params: WorkerParameters
) : CoroutineWorker(appContext, params) {

    private val http = OkHttpClient.Builder()
        .connectTimeout(15, TimeUnit.SECONDS)
        .readTimeout(20, TimeUnit.SECONDS)
        .build()

    override suspend fun doWork(): Result {
        // Trigger backend sync endpoint so isolated per-account sync executes reliably on network recovery
        val backendUrl = inputData.getString("backendUrl") ?: return Result.success()
        return try {
            val req = Request.Builder()
                .url("$backendUrl/api/accounts/sync-all")
                .post(okhttp3.RequestBody.create(null, ByteArray(0)))
                .build()
            http.newCall(req).execute().use { resp ->
                if (resp.isSuccessful) Result.success() else Result.retry()
            }
        } catch (_: Exception) {
            Result.retry()
        }
    }

    companion object {
        fun schedulePeriodic(context: Context, backendUrl: String) {
            val constraints = Constraints.Builder()
                .setRequiredNetworkType(NetworkType.CONNECTED)
                .build()

            val request = PeriodicWorkRequestBuilder<EmailSyncWorker>(15, TimeUnit.MINUTES)
                .setConstraints(constraints)
                .setInputData(workDataOf("backendUrl" to backendUrl))
                .setBackoffCriteria(BackoffPolicy.EXPONENTIAL, 30, TimeUnit.SECONDS)
                .build()

            WorkManager.getInstance(context).enqueueUniquePeriodicWork(
                "all_email_manager_sync",
                ExistingPeriodicWorkPolicy.KEEP,
                request
            )
        }
    }
}
