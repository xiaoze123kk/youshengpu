package com.youshengpu.nativepractice

import android.app.Activity
import android.net.Uri
import android.os.Bundle
import android.os.Message
import android.webkit.WebChromeClient
import android.webkit.CookieManager
import android.webkit.WebResourceRequest
import android.webkit.WebView
import android.webkit.WebViewClient
import android.widget.Button
import android.widget.LinearLayout
import android.widget.TextView
import androidx.webkit.WebViewCompat
import androidx.webkit.WebViewFeature
import app.tauri.plugin.Invoke
import app.tauri.plugin.JSObject
import java.lang.ref.WeakReference

/** Source WebView has no JavaScript interface or Tauri IPC. Only native code polls data. */
object SourceCapture {
    var operation: String? = null
        private set
    var target: String? = null
        private set
    var script: String? = null
        private set
    private var cancelled=false
    private var activity=WeakReference<SourceActivity>(null)
    fun valid(operation: String,target: String,url: String): Boolean = operation.matches(Regex("[A-Za-z0-9_-]{1,128}")) && target.matches(Regex("[A-Za-z0-9]{8}")) && url=="https://yopu.co/view/$target"
    fun begin(op: String,id: String,source: String) { activity.get()?.finish();operation=op;target=id;script=source;cancelled=false }
    fun attach(value: SourceActivity) { activity=WeakReference(value) }
    fun cancel(op: String) { if (op==operation) {cancelled=true;script=null;activity.get()?.finish();activity.clear()} }
    fun closed(op: String) {if (op==operation) {cancelled=true;script=null;activity.clear()}}
    fun evaluate(invoke: Invoke) {
        val args=invoke.getArgs()
        val op=args.getString("operationId")
        if (op!=operation) {invoke.reject("stale-source-operation");return}
        val method=args.getString("method")
        if (method !in setOf("poll","read","release","cancel")) {invoke.reject("invalid-source-method");return}
        if (cancelled) {
            if (method=="poll") invoke.resolve(JSObject().put("version",1).put("operationId",op).put("targetId",target).put("status","cancelled")) else invoke.resolve()
            return
        }
        val web=activity.get()?.webView
        if (web==null || web.url!="https://yopu.co/view/$target") {invoke.resolve();return}
        val arguments=args.getJSONArray("arguments")
        if (arguments.length()>3 || arguments.toString().length>512 || arguments.optString(0)!=op) {invoke.reject("invalid-source-arguments");return}
        val expression="(()=>{try{const a=globalThis.__YOUSHENGPU_CAPTURE__;return a?a.$method(...$arguments):null;}catch{return null;}})()"
        web.evaluateJavascript(expression) {raw ->
            if (op!=operation) {invoke.reject("stale-source-operation")}
            else if (raw.length>65536) {invoke.reject("source-evaluation-too-large")}
            else if (raw=="null") {invoke.resolve()}
            else if (raw=="true" || raw=="false") {invoke.resolveObject(raw=="true")}
            else try {invoke.resolve(JSObject(raw))} catch (_: Exception) {invoke.reject("invalid-source-evaluation")}
        }
    }
}

class SourceActivity: Activity() {
    var webView: WebView?=null
        private set
    private var operation=""
    override fun onCreate(state: Bundle?) {
        super.onCreate(state)
        operation=intent.getStringExtra("operationId")?:""
        val target=intent.getStringExtra("targetId")?:""
        if (!SourceCapture.valid(operation,target,"https://yopu.co/view/$target") || operation!=SourceCapture.operation) {finish();return}
        val layout=LinearLayout(this).apply {orientation=LinearLayout.VERTICAL}
        val notice=TextView(this).apply {text="有谱么来源会话：请自行登录；仅导入你正常打开的目标曲谱。";setPadding(16,12,16,12)}
        val close=Button(this).apply {text="取消并返回有声谱";setOnClickListener {SourceCapture.cancel(operation)}}
        layout.addView(notice);layout.addView(close)
        val web=WebView(this);webView=web
        web.settings.javaScriptEnabled=true
        web.settings.domStorageEnabled=true
        web.settings.allowFileAccess=false
        web.settings.allowContentAccess=false
        web.settings.setSupportMultipleWindows(true)
        CookieManager.getInstance().setAcceptCookie(true)
        CookieManager.getInstance().setAcceptThirdPartyCookies(web,false)
        web.webViewClient=object: WebViewClient() {
            override fun shouldOverrideUrlLoading(view: WebView,request: WebResourceRequest): Boolean {
                if (!request.isForMainFrame) return false
                val url=request.url
                return !SourceNavigation.allowed(url.toString())
            }
        }
        web.webChromeClient=object: WebChromeClient() {
            override fun onCreateWindow(view: WebView,isDialog: Boolean,isUserGesture: Boolean,resultMsg: Message): Boolean {
                if (!isUserGesture) return false
                val popup=WebView(this@SourceActivity)
                popup.settings.javaScriptEnabled=false
                popup.settings.allowFileAccess=false
                popup.settings.allowContentAccess=false
                popup.webViewClient=object: WebViewClient() {
                    override fun shouldOverrideUrlLoading(child: WebView,request: WebResourceRequest): Boolean {
                        val url=request.url.toString()
                        if (request.isForMainFrame) {
                            if (SourceNavigation.allowed(url)) web.loadUrl(url)
                            child.post {child.stopLoading();child.destroy()}
                        }
                        return true
                    }
                }
                (resultMsg.obj as WebView.WebViewTransport).webView=popup
                resultMsg.sendToTarget()
                return true
            }
        }
        if (!WebViewFeature.isFeatureSupported(WebViewFeature.DOCUMENT_START_SCRIPT)) {
            notice.text="当前 Android WebView 不支持来源导入所需能力，请更新系统 WebView。"
        } else {
            WebViewCompat.addDocumentStartJavaScript(web,SourceCapture.script?:"",setOf("https://yopu.co"))
            SourceCapture.attach(this)
            web.loadUrl("https://yopu.co/view/$target")
        }
        layout.addView(web,LinearLayout.LayoutParams(LinearLayout.LayoutParams.MATCH_PARENT,0,1f))
        setContentView(layout)
    }
    override fun onDestroy() {webView?.stopLoading();webView?.destroy();webView=null;SourceCapture.closed(operation);super.onDestroy()}
}
