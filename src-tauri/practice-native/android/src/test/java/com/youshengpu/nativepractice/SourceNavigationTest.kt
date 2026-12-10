package com.youshengpu.nativepractice

import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

class SourceNavigationTest {
    @Test fun acceptsVerifiedSiteAndWechatQrCallback() {
        assertTrue(SourceNavigation.allowed("https://yopu.co/start"))
        assertTrue(SourceNavigation.allowed("https://yopu.co/cb/wx?code=test&state=test"))
        assertTrue(SourceNavigation.allowed("https://open.weixin.qq.com/connect/qrconnect?appid=public_app_id&redirect_uri=https%3A%2F%2Fyopu.co%2Fcb%2Fwx&response_type=code&scope=snsapi_login&state=test_nonce"))
    }
    @Test fun deniesImpersonatedHostsWrongCallbackAndOtherExternalRoutes() {
        for (url in arrayOf(
            "https://open.weixin.qq.com.evil.test/connect/qrconnect?redirect_uri=https%3A%2F%2Fyopu.co%2Fcb%2Fwx",
            "https://open.weixin.qq.com/connect/qrconnect?redirect_uri=https%3A%2F%2Fevil.test%2Fcb%2Fwx",
            "https://open.weixin.qq.com/connect/qrconnect?redirect_uri=https%3A%2F%2Fyopu.co%2Fother",
            "https://open.weixin.qq.com/other?redirect_uri=https%3A%2F%2Fyopu.co%2Fcb%2Fwx",
            "https://open.weixin.qq.com/connect/qrconnect?redirect_uri=https%3A%2F%2Fyopu.co%2Fcb%2Fwx&redirect_uri=https%3A%2F%2Fevil.test",
            "https://open.weixin.qq.com/connect/qrconnect",
            "http://yopu.co/start",
            "https://user:secret@yopu.co/start",
            "https://evil.test/start",
            "not a URL"
        )) assertFalse(url,SourceNavigation.allowed(url))
    }
}
