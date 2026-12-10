package com.youshengpu.nativepractice

import android.app.Activity
import android.content.Intent
import android.net.Uri
import android.provider.OpenableColumns
import android.media.AudioAttributes
import android.media.AudioFocusRequest
import android.media.AudioManager
import android.os.Handler
import android.os.Looper
import androidx.appcompat.app.AppCompatActivity
import app.tauri.annotation.Command
import app.tauri.annotation.InvokeArg
import app.tauri.annotation.TauriPlugin
import app.tauri.plugin.Channel
import app.tauri.plugin.Invoke
import app.tauri.plugin.JSObject
import app.tauri.plugin.Plugin

@InvokeArg
class LifecycleListenerArgs { lateinit var channel: Channel }

/** Audio focus is deliberately never used to resume playback automatically. */
@TauriPlugin
class PracticeNativePlugin(private val activity: Activity): Plugin(activity) {
    private val audio = activity.getSystemService(Activity.AUDIO_SERVICE) as AudioManager
    private var listener: Channel? = null
    private val handler = Handler(Looper.getMainLooper())
    private val focus = AudioFocusRequest.Builder(AudioManager.AUDIOFOCUS_GAIN)
        .setAudioAttributes(AudioAttributes.Builder().setUsage(AudioAttributes.USAGE_MEDIA).setContentType(AudioAttributes.CONTENT_TYPE_MUSIC).build())
        .setWillPauseWhenDucked(true)
        .setOnAudioFocusChangeListener({ change ->
            if (change == AudioManager.AUDIOFOCUS_GAIN) emit("focusGained")
            else if (change == AudioManager.AUDIOFOCUS_LOSS || change == AudioManager.AUDIOFOCUS_LOSS_TRANSIENT || change == AudioManager.AUDIOFOCUS_LOSS_TRANSIENT_CAN_DUCK) emit("audioInterrupted")
        },handler).build()

    private fun emit(kind: String) { listener?.send(JSObject().put("kind",kind)) }
    @Command fun setLifecycleListener(invoke: Invoke) {
        listener=invoke.parseArgs(LifecycleListenerArgs::class.java).channel
        invoke.resolve()
    }
    @Command fun clearLifecycleListener(invoke: Invoke) { listener=null; invoke.resolve() }
    @Command fun acquireAudioFocus(invoke: Invoke) {
        val granted=audio.requestAudioFocus(focus)==AudioManager.AUDIOFOCUS_REQUEST_GRANTED
        invoke.resolve(JSObject().put("granted",granted))
    }
    @Command fun releaseAudioFocus(invoke: Invoke) { audio.abandonAudioFocusRequest(focus);invoke.resolve() }
    override fun onPause(activity: AppCompatActivity) { emit("background");audio.abandonAudioFocusRequest(focus) }
    override fun onResume(activity: AppCompatActivity) { emit("foreground") }
    override fun onDestroy(activity: AppCompatActivity) { listener=null;audio.abandonAudioFocusRequest(focus) }

    @Command fun selectedFileInfo(invoke: Invoke) {
        val raw=invoke.getArgs().getString("uri")
        val uri=Uri.parse(raw)
        if (raw.length>8192 || raw.any {it.isISOControl()} || uri.scheme!="content" || uri.authority.isNullOrEmpty()) {invoke.reject("invalid-selected-content-uri");return}
        try {
            val columns=arrayOf(OpenableColumns.DISPLAY_NAME,OpenableColumns.SIZE)
            activity.contentResolver.query(uri,columns,null,null,null)?.use {cursor ->
                if (!cursor.moveToFirst()) {invoke.reject("selected-file-info-unavailable");return}
                val nameIndex=cursor.getColumnIndex(OpenableColumns.DISPLAY_NAME)
                val sizeIndex=cursor.getColumnIndex(OpenableColumns.SIZE)
                val name=if (nameIndex>=0&&!cursor.isNull(nameIndex)) cursor.getString(nameIndex) else null
                if (name.isNullOrEmpty()) {invoke.reject("selected-file-name-unavailable");return}
                val size=if (sizeIndex>=0&&!cursor.isNull(sizeIndex)) cursor.getLong(sizeIndex).takeIf {it>=0} else null
                invoke.resolve(JSObject().put("displayName",name).put("size",size))
                return
            }
            invoke.reject("selected-file-info-unavailable")
        }catch (_: SecurityException) {invoke.reject("selected-file-permission-denied")}
        catch (_: Exception) {invoke.reject("selected-file-info-unavailable")}
    }
    @Command fun openSource(invoke: Invoke) {
        val args=invoke.getArgs()
        val operation=args.getString("operationId")
        val target=args.getString("targetId")
        val url=args.getString("url")
        if (!SourceCapture.valid(operation,target,url)) { invoke.reject("invalid-source-identity");return }
        val script=args.getString("script")
        if (script.length>65536) {invoke.reject("source-script-too-large");return}
        activity.runOnUiThread {
            SourceCapture.begin(operation,target,script)
            activity.startActivity(Intent(activity,SourceActivity::class.java).putExtra("operationId",operation).putExtra("targetId",target))
            invoke.resolve()
        }
    }
    @Command fun evaluateSource(invoke: Invoke) {
        activity.runOnUiThread { SourceCapture.evaluate(invoke) }
    }
    @Command fun cancelSource(invoke: Invoke) {
        val operation=invoke.getArgs().getString("operationId")
        activity.runOnUiThread { SourceCapture.cancel(operation);invoke.resolve() }
    }
}
