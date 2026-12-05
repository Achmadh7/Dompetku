# R8 / ProGuard rules for Dompetku (Capacitor Android)

# Keep WebView JavaScript bridge interfaces
-keepattributes *Annotation*
-keepclassmembers class * {
    @android.webkit.JavascriptInterface <methods>;
}

# Keep Capacitor bridge and plugins invoked via reflection
-keep class com.getcapacitor.** { *; }
-keep class * extends com.getcapacitor.Plugin { *; }
-keep class id.dompetku.dompetku.MainActivity { *; }

# Preserve source/line numbers for readable R8 crash traces (mapping.txt handles symbols)
-keepattributes SourceFile,LineNumberTable
-renamesourcefileattribute SourceFile
