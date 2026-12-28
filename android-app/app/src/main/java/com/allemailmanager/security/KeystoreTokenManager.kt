package com.allemailmanager.security

import android.content.Context
import androidx.security.crypto.EncryptedSharedPreferences
import androidx.security.crypto.MasterKey

class KeystoreTokenManager(context: Context) {
    private val masterKey = MasterKey.Builder(context)
        .setKeyScheme(MasterKey.KeyScheme.AES256_GCM)
        .build()

    private val prefs = EncryptedSharedPreferences.create(
        context,
        "aem_secure_token_vault",
        masterKey,
        EncryptedSharedPreferences.PrefKeyEncryptionScheme.AES256_SIV,
        EncryptedSharedPreferences.PrefValueEncryptionScheme.AES256_GCM
    )

    fun saveAccountTokens(accountId: String, accessToken: String, refreshToken: String?) {
        prefs.edit()
            .putString("access_$accountId", accessToken)
            .apply {
                if (refreshToken != null) putString("refresh_$accountId", refreshToken)
            }
            .apply()
    }

    fun getAccessToken(accountId: String): String? =
        prefs.getString("access_$accountId", null)

    fun getRefreshToken(accountId: String): String? =
        prefs.getString("refresh_$accountId", null)

    fun revokeAndClear(accountId: String) {
        prefs.edit()
            .remove("access_$accountId")
            .remove("refresh_$accountId")
            .apply()
    }
}
