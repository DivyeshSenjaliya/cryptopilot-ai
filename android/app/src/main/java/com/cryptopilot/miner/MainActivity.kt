package com.cryptopilot.miner

import android.Manifest
import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.content.IntentFilter
import android.content.pm.PackageManager
import android.os.Build
import android.os.Bundle
import android.view.View
import android.widget.Button
import android.widget.EditText
import android.widget.ScrollView
import android.widget.TextView
import android.widget.Toast
import androidx.appcompat.app.AppCompatActivity
import androidx.core.app.ActivityCompat
import androidx.core.content.ContextCompat
import org.json.JSONObject
import java.net.HttpURLConnection
import java.net.URL
import java.net.URLEncoder
import kotlin.concurrent.thread

class MainActivity : AppCompatActivity() {

    private lateinit var btnCoinAll: Button
    private lateinit var btnCoinLtc: Button
    private lateinit var btnCoinDoge: Button
    private lateinit var btnCoinSol: Button
    private lateinit var btnCoinBtc: Button
    private lateinit var tvWalletLabel: TextView
    private lateinit var etWallet: EditText
    private lateinit var etThreads: EditText
    private lateinit var tvMaxThreads: TextView
    private lateinit var btnStart: Button
    private lateinit var btnStop: Button
    private lateinit var tvStatus: TextView
    private lateinit var tvHashrate: TextView
    private lateinit var tvShares: TextView
    private lateinit var tvRewards: TextView
    private lateinit var btnSyncRewards: Button
    private lateinit var tvLogs: TextView
    private lateinit var scrollLogs: ScrollView

    private val defaultWallets = linkedMapOf(
        "LTC" to "ltc1q9vy0w39fl9qnt6yse7jlk74jmt0u0lzv2eukyr",
        "DOGE" to "DDpWfrQzoDuTKPbzr5da7t7Huo6pMU81ND",
        "SOL" to "7uNWnmgNw7LpRX8TXizEErbtQ3BXTbncHXtkTbLaskMg",
        "BTC" to "1Dt8nyV3JQoqwS7ujqVoSR9LrGuhFcWxYu"
    )

    private var selectedCoin = "ALL"
    private val logLines = ArrayDeque<String>(150)

    private val receiver = object : BroadcastReceiver() {
        override fun onReceive(context: Context?, intent: Intent?) {
            when (intent?.action) {
                MiningService.BROADCAST_LOG -> {
                    val msg = intent.getStringExtra("message") ?: return
                    appendLog(msg)
                }
                MiningService.BROADCAST_STATS -> {
                    val hashrate = intent.getStringExtra("hashrate")
                    val shares = intent.getIntExtra("shares", 0)
                    if (!hashrate.isNullOrEmpty() && hashrate != "—") {
                        tvHashrate.text = "$hashrate H/s"
                    }
                    tvShares.text = shares.toString()
                }
                MiningService.BROADCAST_STATE -> {
                    val running = intent.getBooleanExtra("running", false)
                    val label = intent.getStringExtra("label") ?: selectedCoin
                    updateRunningUi(running, label)
                }
            }
        }
    }

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        setContentView(R.layout.activity_main)

        btnCoinAll = findViewById(R.id.btnCoinAll)
        btnCoinLtc = findViewById(R.id.btnCoinLtc)
        btnCoinDoge = findViewById(R.id.btnCoinDoge)
        btnCoinSol = findViewById(R.id.btnCoinSol)
        btnCoinBtc = findViewById(R.id.btnCoinBtc)
        tvWalletLabel = findViewById(R.id.tvWalletLabel)
        etWallet = findViewById(R.id.etWallet)
        etThreads = findViewById(R.id.etThreads)
        tvMaxThreads = findViewById(R.id.tvMaxThreads)
        btnStart = findViewById(R.id.btnStart)
        btnStop = findViewById(R.id.btnStop)
        tvStatus = findViewById(R.id.tvStatus)
        tvHashrate = findViewById(R.id.tvHashrate)
        tvShares = findViewById(R.id.tvShares)
        tvRewards = findViewById(R.id.tvRewards)
        btnSyncRewards = findViewById(R.id.btnSyncRewards)
        tvLogs = findViewById(R.id.tvLogs)
        scrollLogs = findViewById(R.id.scrollLogs)

        val cores = Runtime.getRuntime().availableProcessors()
        val defaultThreads = (cores / 2).coerceAtLeast(1)
        etThreads.setText(defaultThreads.toString())
        tvMaxThreads.text = "(of $cores cores)"

        btnCoinAll.setOnClickListener { selectCoin("ALL") }
        btnCoinLtc.setOnClickListener { selectCoin("LTC") }
        btnCoinDoge.setOnClickListener { selectCoin("DOGE") }
        btnCoinSol.setOnClickListener { selectCoin("SOL") }
        btnCoinBtc.setOnClickListener { selectCoin("BTC") }

        selectCoin("ALL")
        requestNotifPermission()
        updateRunningUi(MiningService.isRunning, MiningService.activeCoinLabel)

        btnStart.setOnClickListener {
            val threads = etThreads.text.toString().toIntOrNull()?.coerceIn(1, cores) ?: defaultThreads
            val intent = Intent(this, MiningService::class.java).apply {
                action = MiningService.ACTION_START
                putExtra(MiningService.EXTRA_THREADS, threads)
                if (selectedCoin == "ALL") {
                    val targets = ArrayList(defaultWallets.map { "${it.key}:${it.value}" })
                    putStringArrayListExtra(MiningService.EXTRA_TARGETS, targets)
                    putExtra(MiningService.EXTRA_ROTATE_MINUTES, 15)
                } else {
                    val wallet = etWallet.text.toString().trim()
                    if (wallet.length < 20) {
                        Toast.makeText(this@MainActivity, "Enter a valid $selectedCoin wallet address", Toast.LENGTH_SHORT).show()
                        return@setOnClickListener
                    }
                    putExtra(MiningService.EXTRA_COIN, selectedCoin)
                    putExtra(MiningService.EXTRA_WALLET, wallet)
                }
            }
            ContextCompat.startForegroundService(this, intent)
            updateRunningUi(true, if (selectedCoin == "ALL") "LTC (Auto)" else selectedCoin)
        }

        btnStop.setOnClickListener {
            val intent = Intent(this, MiningService::class.java).apply {
                action = MiningService.ACTION_STOP
            }
            startService(intent)
            updateRunningUi(false, "Stopped")
        }

        btnSyncRewards.setOnClickListener {
            syncRewards()
        }
    }

    private fun selectCoin(coin: String) {
        selectedCoin = coin
        if (coin == "ALL") {
            tvWalletLabel.text = "Auto-Rotate Mode (15m per coin)"
            etWallet.setText("LTC -> DOGE -> SOL -> BTC (4 saved wallets)")
            etWallet.isEnabled = false
            btnStart.text = "Start ALL Coins"
            tvRewards.text = "Tap Sync for all 4 balances"
        } else {
            tvWalletLabel.text = "$coin Wallet Address"
            etWallet.setText(defaultWallets[coin].orEmpty())
            etWallet.isEnabled = !MiningService.isRunning
            btnStart.text = "Start $coin Mining"
            tvRewards.text = "0.00000000 $coin"
        }

        val coinButtons = mapOf(
            "ALL" to btnCoinAll,
            "LTC" to btnCoinLtc,
            "DOGE" to btnCoinDoge,
            "SOL" to btnCoinSol,
            "BTC" to btnCoinBtc
        )
        coinButtons.forEach { (key, button) ->
            val active = key == coin
            button.setBackgroundColor(if (active) 0xFF10B981.toInt() else 0xFF27272A.toInt())
            button.setTextColor(if (active) 0xFF042F2E.toInt() else 0xFFF4F4F5.toInt())
        }
    }

    private fun fetchBalance(coin: String, wallet: String): String {
        val url = URL("https://api.unmineable.com/v4/address/${URLEncoder.encode(wallet, "UTF-8")}?coin=$coin")
        val conn = (url.openConnection() as HttpURLConnection).apply {
            connectTimeout = 8000
            readTimeout = 8000
        }
        val body = conn.inputStream.bufferedReader().use { it.readText() }
        val data = JSONObject(body).optJSONObject("data")
        return data?.optString("balance", "0") ?: "0"
    }

    private fun syncRewards() {
        val coin = selectedCoin
        val singleWallet = etWallet.text.toString().trim()

        btnSyncRewards.isEnabled = false
        btnSyncRewards.text = "..."
        thread {
            try {
                val display = if (coin == "ALL") {
                    defaultWallets.entries.joinToString(" | ") { (c, w) ->
                        "$c:${fetchBalance(c, w)}"
                    }
                } else {
                    "${fetchBalance(coin, singleWallet)} $coin"
                }
                runOnUiThread {
                    tvRewards.text = display
                    btnSyncRewards.isEnabled = true
                    btnSyncRewards.text = "Sync"
                }
            } catch (e: Exception) {
                runOnUiThread {
                    Toast.makeText(this, "Sync failed: ${e.message}", Toast.LENGTH_SHORT).show()
                    btnSyncRewards.isEnabled = true
                    btnSyncRewards.text = "Sync"
                }
            }
        }
    }

    override fun onStart() {
        super.onStart()
        val filter = IntentFilter().apply {
            addAction(MiningService.BROADCAST_LOG)
            addAction(MiningService.BROADCAST_STATS)
            addAction(MiningService.BROADCAST_STATE)
        }
        ContextCompat.registerReceiver(this, receiver, filter, ContextCompat.RECEIVER_NOT_EXPORTED)
        updateRunningUi(MiningService.isRunning, MiningService.activeCoinLabel)
    }

    override fun onStop() {
        unregisterReceiver(receiver)
        super.onStop()
    }

    private fun updateRunningUi(running: Boolean, label: String) {
        btnStart.isEnabled = !running
        btnStop.isEnabled = running
        etWallet.isEnabled = !running && selectedCoin != "ALL"
        etThreads.isEnabled = !running
        btnCoinAll.isEnabled = !running
        btnCoinLtc.isEnabled = !running
        btnCoinDoge.isEnabled = !running
        btnCoinSol.isEnabled = !running
        btnCoinBtc.isEnabled = !running
        tvStatus.text = if (running) "Mining $label" else "Stopped"
        tvStatus.setTextColor(if (running) 0xFF10B981.toInt() else 0xFFF4F4F5.toInt())
    }

    private fun appendLog(line: String) {
        if (logLines.size >= 150) {
            logLines.removeFirst()
        }
        logLines.addLast(line)
        tvLogs.text = logLines.joinToString("\n")
        scrollLogs.post { scrollLogs.fullScroll(View.FOCUS_DOWN) }
    }

    private fun requestNotifPermission() {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
            if (ContextCompat.checkSelfPermission(this, Manifest.permission.POST_NOTIFICATIONS) != PackageManager.PERMISSION_GRANTED) {
                ActivityCompat.requestPermissions(this, arrayOf(Manifest.permission.POST_NOTIFICATIONS), 1)
            }
        }
    }
}
