package com.allemailmanager.data

import android.content.Context
import androidx.room.*
import kotlinx.coroutines.flow.Flow

@Entity(tableName = "email_accounts")
data class EmailAccountEntity(
    @PrimaryKey val id: String,
    val provider: String, // "gmail" | "outlook" | "imap"
    val email: String,
    val displayName: String,
    val status: String, // "connected" | "syncing" | "error" | "token_expired"
    val unreadCount: Int,
    val lastSyncAt: Long?,
    val lastError: String?,
    val notificationsEnabled: Boolean = true,
    val privacyPreview: Boolean = true,
    val historyCursor: String? = null
)

@Entity(
    tableName = "email_messages",
    indices = [Index(value = ["accountId", "remoteId"], unique = true)]
)
data class EmailMessageEntity(
    @PrimaryKey val id: String,
    val accountId: String,
    val accountEmail: String,
    val provider: String,
    val remoteId: String,
    val senderName: String,
    val senderEmail: String,
    val subject: String,
    val preview: String,
    val bodyText: String,
    val bodyHtml: String?,
    val receivedAtEpoch: Long,
    val isRead: Boolean,
    val hasAttachments: Boolean,
    val verificationCode: String?,
    val isSecurityAlert: Boolean
)

@Dao
interface EmailDao {
    @Query("SELECT * FROM email_accounts ORDER BY email ASC")
    fun observeAccounts(): Flow<List<EmailAccountEntity>>

    @Insert(onConflict = OnConflictStrategy.REPLACE)
    suspend fun upsertAccount(account: EmailAccountEntity)

    @Query("DELETE FROM email_accounts WHERE id = :accountId")
    suspend fun deleteAccount(accountId: String)

    @Query("SELECT * FROM email_messages ORDER BY receivedAtEpoch DESC LIMIT 250")
    fun observeUnifiedInbox(): Flow<List<EmailMessageEntity>>

    @Query("SELECT * FROM email_messages WHERE verificationCode IS NOT NULL ORDER BY receivedAtEpoch DESC")
    fun observeVerificationCodes(): Flow<List<EmailMessageEntity>>

    @Query("SELECT * FROM email_messages WHERE isSecurityAlert = 1 ORDER BY receivedAtEpoch DESC")
    fun observeSecurityAlerts(): Flow<List<EmailMessageEntity>>

    @Insert(onConflict = OnConflictStrategy.IGNORE)
    suspend fun insertMessages(messages: List<EmailMessageEntity>)
}

@Database(
    entities = [EmailAccountEntity::class, EmailMessageEntity::class],
    version = 1,
    exportSchema = false
)
abstract class EmailDatabase : RoomDatabase() {
    abstract fun emailDao(): EmailDao

    companion object {
        @Volatile private var INSTANCE: EmailDatabase? = null

        fun getInstance(context: Context): EmailDatabase =
            INSTANCE ?: synchronized(this) {
                INSTANCE ?: Room.databaseBuilder(
                    context.applicationContext,
                    EmailDatabase::class.java,
                    "all_email_manager.db"
                ).build().also { INSTANCE = it }
            }
    }
}
