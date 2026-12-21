# Keep JavascriptInterface methods intact if minification is ever enabled
-keepclassmembers class id.eduos.portal.EduOSBridge {
    @android.webkit.JavascriptInterface <methods>;
}
