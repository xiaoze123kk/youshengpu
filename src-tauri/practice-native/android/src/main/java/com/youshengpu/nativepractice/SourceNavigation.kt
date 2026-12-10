package com.youshengpu.nativepractice

import java.net.URI
import java.net.URLDecoder

/** Only the source's observed WeChat QR endpoint and own callback are admitted. */
object SourceNavigation {
    fun allowed(value: String): Boolean = try {
        val uri=URI(value)
        if (uri.scheme!="https" || uri.port!=-1 || uri.rawUserInfo!=null) false
        else if (uri.host=="yopu.co") true
        else if (uri.host!="open.weixin.qq.com" || uri.rawPath!="/connect/qrconnect") false
        else {
            val redirects=(uri.rawQuery?:"").split('&').map {it.split('=',limit=2)}
                .filter {URLDecoder.decode(it[0],"UTF-8")=="redirect_uri"}
            if (redirects.size!=1 || redirects[0].size!=2) false
            else {
                val callback=URI(URLDecoder.decode(redirects[0][1],"UTF-8"))
                callback.scheme=="https"&&callback.host=="yopu.co"&&callback.port==-1&&callback.rawUserInfo==null&&callback.rawPath=="/cb/wx"
            }
        }
    }catch (_: Exception) {false}
}
