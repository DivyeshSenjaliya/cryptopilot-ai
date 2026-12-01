package com.cryptopilot.miner

import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.Service
import android.content.Intent
import android.os.Build
import android.os.IBinder
import android.os.PowerManager
import androidx.core.app.NotificationCompat
import java.io.BufferedReader
import java.io.File
import java.io.InputStreamReader
import java.util.concurrent.TimeUnit
import kotlin.concurrent.thread

class MiningService : Service() {

    companion object {
        const val ACTION_START = "com.cryptopilot.miner.START"
        const val ACTION_STOP = "com.cryptopilot.miner.STOP"
        const val EXTRA_WALLET = "wallet"
        const val EXTRA_COIN = "coin"
        const val EXTRA_THREADS = "threads"
        const val EXTRA_TARGETS = "targets"
        const val EXTRA_ROTATE_MINUTES = "rotate_minutes"

        const val BROADCAST_LOG = "com.cryptopilot.miner.LOG"
        const val BROADCAST_STATS = "com.cryptopilot.miner.STATS"
        const val BROADCAST_STATE = "com.cryptopilot.miner.STATE"

        private const val CHANNEL_ID = "cryptopilot_mining"
        private const val NOTIF_ID = 101

        @Volatile
        var isRunning: Boolean = false
            private set

        @Volatile
        var activeCoinLabel: String = "LTC"
            private set
    }

    private var minerProcess: Process? = null
    private var wakeLock: PowerManager.WakeLock? = null
    private var acceptedShares = 0
    private var currentCoin = "LTC"

    private val miningKeywords = listOf(
        "speed", "h/s", "accepted", "rejected", "new job", "diff ",
        "use pool", "rx/0", "randomx", "share", "net ", "miner ",
        "connect", "error", "failed", "timeout"
    )

    override fun onBind(intent: Intent?): IBinder? = null

    override fun onStartCommand(intent: Intent?, flags: Int, startId: Int): Int {
        when (intent?.action) {
            ACTION_START -> {
                val threads = intent.getIntExtra(EXTRA_THREADS, 2).coerceAtLeast(1)
                val targets = intent.getStringArrayListExtra(EXTRA_TARGETS)
                val rotateMinutes = intent.getIntExtra(EXTRA_ROTATE_MINUTES, 15).coerceAtLeast(1)

                if (!isRunning) {
                    if (!targets.isNullOrEmpty()) {
                        val parsed = targets.mapNotNull { entry ->
                            val parts = entry.split(":", limit = 2)
                            if (parts.size == 2 && parts[1].isNotBlank()) parts[0] to parts[1] else null
                        }
                        if (parsed.isNotEmpty()) {
                            startForeground(NOTIF_ID, createNotification("Starting Auto-Rotate miner..."))
                            startRotationMiner(parsed, threads, rotateMinutes)
                        }
                    } else {
                        val wallet = intent.getStringExtra(EXTRA_WALLET)?.trim().orEmpty()
                        val coin = intent.getStringExtra(EXTRA_COIN)?.trim()?.uppercase().orEmpty().ifEmpty { "LTC" }
                        if (wallet.isNotEmpty()) {
                            startForeground(NOTIF_ID, createNotification("Starting $coin RandomX miner..."))
                            startRotationMiner(listOf(coin to wallet), threads, 0)
                        }
                    }
                }
            }
            ACTION_STOP -> {
                stopMiner()
                stopSelf()
            }
        }
        return START_NOT_STICKY
    }

    private fun startRotationMiner(targets: List<Pair<String, String>>, threads: Int, rotateMinutes: Int) {
        val binFile = File(applicationInfo.nativeLibraryDir, "libxmrig.so")
        if (!binFile.exists() || !binFile.canExecute()) {
            sendLog("ERROR: XMRig binary not executable at ${binFile.absolutePath}")
            broadcastState(false, "Stopped")
            stopSelf()
            return
        }

        val pm = getSystemService(POWER_SERVICE) as PowerManager
        wakeLock = pm.newWakeLock(PowerManager.PARTIAL_WAKE_LOCK, "CryptoPilot::MiningWakeLock").apply {
            acquire(10 * 60 * 60 * 1000L)
        }

        isRunning = true
        acceptedShares = 0
        val isAutoRotate = targets.size > 1 && rotateMinutes > 0
        if (isAutoRotate) {
            sendLog("Auto-Rotate enabled: cycling ${targets.joinToString(" -> ") { it.first }} every ${rotateMinutes}m ($threads threads)")
        }

        thread(name = "xmrig-runner") {
            var index = 0
            try {
                while (isRunning) {
                    val (coin, wallet) = targets[index % targets.size]
                    currentCoin = coin
                    activeCoinLabel = if (isAutoRotate) "$coin (Auto)" else coin
                    broadcastState(true, activeCoinLabel)
                    sendLog("Started $coin (RandomX) mining on rx.unmineable.com:3333 ($threads threads)")

                    val cmd = listOf(
                        binFile.absolutePath,
                        "-a", "rx/0",
                        "-o", "rx.unmineable.com:3333",
                        "-u", "$coin:$wallet.android",
                        "-p", "x",
                        "-t", threads.toString(),
                        "--no-color",
                        "--donate-level=1"
                    )
                    val process = ProcessBuilder(cmd)
                        .redirectErrorStream(true)
                        .start()
                    minerProcess = process

                    val readerThread = thread(name = "xmrig-log-reader") {
                        try {
                            BufferedReader(InputStreamReader(process.inputStream)).use { reader ->
                                var line: String?
                                while (reader.readLine().also { line = it } != null) {
                                    val text = line?.trim().orEmpty()
                                    if (text.isEmpty() || text.startsWith("*")) continue
                                    parseStats(text)
                                    if (isCryptoMiningLog(text)) {
                                        sendLog("[$coin] $text")
                                    }
                                }
                            }
                        } catch (_: Exception) {
                        }
                    }

                    if (isAutoRotate) {
                        val exitedEarly = process.waitFor(rotateMinutes.toLong(), TimeUnit.MINUTES)
                        if (!exitedEarly && isRunning) {
                            sendLog("Rotating from $coin to next coin...")
                            process.destroy()
                            process.waitFor(3, TimeUnit.SECONDS)
                        }
                    } else {
                        val code = process.waitFor()
                        sendLog("Miner stopped (exit code $code)")
                        break
                    }
                    readerThread.join(1000)
                    index++
                }
            } catch (e: Exception) {
                sendLog("ERROR: ${e.message ?: "Miner failed"}")
            } finally {
                isRunning = false
                minerProcess = null
                releaseWakeLock()
                broadcastState(false, "Stopped")
                stopForeground(STOP_FOREGROUND_REMOVE)
                stopSelf()
            }
        }
    }

    private fun isCryptoMiningLog(line: String): Boolean {
        val lower = line.lowercase()
        return miningKeywords.any { lower.contains(it) }
    }

    private fun parseStats(line: String) {
        val speedMatch = Regex("""speed\s+10s/60s/15m\s+([\d.]+|n/a)""", RegexOption.IGNORE_CASE).find(line)
        val hashrate = speedMatch?.groupValues?.get(1)?.takeIf { it != "n/a" }

        val shareMatch = Regex("""accepted\s+\((\d+)/\d+\)""", RegexOption.IGNORE_CASE).find(line)
        if (shareMatch != null) {
            acceptedShares = shareMatch.groupValues[1].toIntOrNull() ?: acceptedShares
        }

        if (hashrate != null || shareMatch != null) {
            val intent = Intent(BROADCAST_STATS).apply {
                setPackage(packageName)
                putExtra("hashrate", hashrate ?: "—")
                putExtra("shares", acceptedShares)
            }
            sendBroadcast(intent)
            if (hashrate != null) {
                val mgr = getSystemService(NOTIFICATION_SERVICE) as NotificationManager
                mgr.notify(NOTIF_ID, createNotification("Mining $currentCoin • $hashrate H/s • $acceptedShares shares"))
            }
        }
    }

    private fun stopMiner() {
        isRunning = false
        minerProcess?.destroy()
        minerProcess = null
        releaseWakeLock()
        broadcastState(false, "Stopped")
    }

    private fun releaseWakeLock() {
        try {
            if (wakeLock?.isHeld == true) wakeLock?.release()
        } catch (_: Exception) {
        }
        wakeLock = null
    }

    private fun sendLog(msg: String) {
        val intent = Intent(BROADCAST_LOG).apply {
            setPackage(packageName)
            putExtra("message", msg)
        }
        sendBroadcast(intent)
    }

    private fun broadcastState(running: Boolean, label: String) {
        val intent = Intent(BROADCAST_STATE).apply {
            setPackage(packageName)
            putExtra("running", running)
            putExtra("label", label)
        }
        sendBroadcast(intent)
    }

    private fun createNotification(text: String): Notification {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            val channel = NotificationChannel(
                CHANNEL_ID,
                "CryptoPilot Mining",
                NotificationManager.IMPORTANCE_LOW
            )
            val mgr = getSystemService(NOTIFICATION_SERVICE) as NotificationManager
            mgr.createNotificationChannel(channel)
        }
        return NotificationCompat.Builder(this, CHANNEL_ID)
            .setContentTitle("CryptoPilot Miner")
            .setContentText(text)
            .setSmallIcon(android.R.drawable.ic_media_play)
            .setOngoing(true)
            .build()
    }

    override fun onDestroy() {
        stopMiner()
        super.onDestroy()
    }
}
