package id.eduos.portal

import android.webkit.JavascriptInterface
import org.json.JSONObject

class EduOSBridge(private val host: MainActivity) {

    @JavascriptInterface
    fun isNativeApp(): Boolean = true

    @JavascriptInterface
    fun getAppVersion(): String = BuildConfig.VERSION_NAME

    @JavascriptInterface
    fun getPlatform(): String = "android"

    @JavascriptInterface
    fun openCustomTabForAuth(authUrl: String) {
        host.runOnUiThread {
            host.launchCustomTab(authUrl)
        }
    }

    @JavascriptInterface
    fun openSchoolSwitcher() {
        host.runOnUiThread {
            host.showSchoolSwitcherFromWeb()
        }
    }

    @JavascriptInterface
    fun openExternalUrl(url: String) {
        host.runOnUiThread {
            host.openExternalApp(url)
        }
    }

    @JavascriptInterface
    fun enableExambroMode(sessionToken: String): Boolean {
        host.runOnUiThread {
            host.setExambroMode(true, sessionToken)
        }
        return true
    }

    @JavascriptInterface
    fun disableExambroMode(): Boolean {
        host.runOnUiThread {
            host.setExambroMode(false, "")
        }
        return true
    }

    @JavascriptInterface
    fun getExambroStatusJson(): String {
        val status = JSONObject()
        status.put("isNativeApp", true)
        status.put("exambroActive", host.isExambroActive)
        status.put("isInMultiWindow", host.isCurrentlyInMultiWindow())
        status.put("isLockTaskActive", host.isLockTaskRunning())
        status.put("appVersion", BuildConfig.VERSION_NAME)
        return status.toString()
    }
}
