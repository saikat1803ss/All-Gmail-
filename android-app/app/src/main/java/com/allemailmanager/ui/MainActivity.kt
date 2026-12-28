package com.allemailmanager.ui

import android.os.Bundle
import androidx.activity.ComponentActivity
import androidx.activity.compose.setContent
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalClipboardManager
import androidx.compose.ui.text.AnnotatedString
import androidx.compose.ui.unit.dp
import androidx.compose.ui.viewinterop.AndroidView
import com.allemailmanager.data.EmailDatabase
import com.google.android.gms.ads.AdRequest
import com.google.android.gms.ads.AdSize
import com.google.android.gms.ads.AdView
import com.google.android.gms.ads.MobileAds

class MainActivity : ComponentActivity() {
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        MobileAds.initialize(this)
        val db = EmailDatabase.getInstance(this)

        setContent {
            MaterialTheme {
                AllEmailManagerScreen(db = db)
            }
        }
    }
}

@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun AllEmailManagerScreen(db: EmailDatabase) {
    val accounts by db.emailDao().observeAccounts().collectAsState(initial = emptyList())
    val messages by db.emailDao().observeUnifiedInbox().collectAsState(initial = emptyList())
    val otpMessages by db.emailDao().observeVerificationCodes().collectAsState(initial = emptyList())
    val clipboard = LocalClipboardManager.current
    var selectedTab by remember { mutableIntStateOf(0) }

    Scaffold(
        topBar = {
            TopAppBar(title = { Text("All Email Manager") })
        },
        bottomBar = {
            NavigationBar {
                NavigationBarItem(
                    selected = selectedTab == 0,
                    onClick = { selectedTab = 0 },
                    icon = {},
                    label = { Text("Dashboard") }
                )
                NavigationBarItem(
                    selected = selectedTab == 1,
                    onClick = { selectedTab = 1 },
                    icon = {},
                    label = { Text("Inbox") }
                )
                NavigationBarItem(
                    selected = selectedTab == 2,
                    onClick = { selectedTab = 2 },
                    icon = {},
                    label = { Text("OTP Center") }
                )
            }
        }
    ) { padding ->
        Column(
            modifier = Modifier
                .fillMaxSize()
                .padding(padding)
                .padding(16.dp)
        ) {
            when (selectedTab) {
                0 -> {
                    Text(
                        text = "Connected Accounts: ${accounts.size}",
                        style = MaterialTheme.typography.titleMedium
                    )
                    Spacer(Modifier.height(12.dp))
                    LazyColumn(modifier = Modifier.weight(1f)) {
                        items(accounts) { acc ->
                            ListItem(
                                headlineContent = { Text(acc.email) },
                                supportingContent = { Text("${acc.provider.uppercase()} · ${acc.status} · ${acc.unreadCount} unread") }
                            )
                            HorizontalDivider()
                        }
                    }
                    // Policy-compliant Dashboard Banner Ad (Test Unit ID)
                    AdMobBanner(adUnitId = "ca-app-pub-3940256099942544/6300978111")
                }
                1 -> {
                    LazyColumn(modifier = Modifier.fillMaxSize()) {
                        items(messages) { msg ->
                            ListItem(
                                headlineContent = { Text(msg.subject) },
                                supportingContent = { Text("${msg.senderName} · ${msg.accountEmail}\n${msg.preview}") }
                            )
                            HorizontalDivider()
                        }
                    }
                }
                2 -> {
                    // Ad-free Verification Code Center
                    LazyColumn(modifier = Modifier.fillMaxSize()) {
                        items(otpMessages) { otp ->
                            ListItem(
                                headlineContent = { Text("${otp.verificationCode ?: ""} — ${otp.subject}") },
                                supportingContent = { Text("${otp.senderEmail} · ${otp.accountEmail}") },
                                trailingContent = {
                                    TextButton(onClick = {
                                        otp.verificationCode?.let {
                                            clipboard.setText(AnnotatedString(it))
                                        }
                                    }) {
                                        Text("Copy")
                                    }
                                }
                            )
                            HorizontalDivider()
                        }
                    }
                }
            }
        }
    }
}

@Composable
fun AdMobBanner(adUnitId: String) {
    AndroidView(
        modifier = Modifier.fillMaxWidth(),
        factory = { ctx ->
            AdView(ctx).apply {
                setAdSize(AdSize.BANNER)
                this.adUnitId = adUnitId
                loadAd(AdRequest.Builder().build())
            }
        }
    )
}
