# Keep WebView JS bridge safe if minification is later enabled
-keepclassmembers class * {
    @android.webkit.JavascriptInterface <methods>;
}
-keepattributes *Annotation*
