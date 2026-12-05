# Preserve line numbers, annotations, and metadata for R8 mapping.txt & reflection
-keepattributes SourceFile,LineNumberTable,*Annotation*,Signature,InnerClasses,EnclosingMethod,JavascriptInterface
-renamesourcefileattribute SourceFile

# WebView JavascriptInterface methods (Capacitor MessageHandler)
-keepclassmembers class * {
    @android.webkit.JavascriptInterface <methods>;
}

# Sings Android components & custom Capacitor plugins
-keep class com.singstudio.app.MainActivity { *; }
-keep class com.singstudio.app.StartupAdPlugin { *; }

# Capacitor core, annotations, official plugins (@capacitor/filesystem, @capacitor/share), and Cordova compatibility
-keep class com.getcapacitor.** { *; }
-keep @com.getcapacitor.annotation.CapacitorPlugin class * { *; }
-keep class * extends com.getcapacitor.Plugin { *; }
-keep class com.getcapacitor.annotation.** { *; }
-keep class com.getcapacitor.PluginMethod { *; }
-keep class com.getcapacitor.MessageHandler { *; }
-keep class com.getcapacitor.BridgeActivity { *; }
-keep class com.capacitorjs.plugins.** { *; }
-keep class org.apache.cordova.** { *; }

# Google Mobile Ads (AdMob)
-keep class com.google.android.gms.ads.** { *; }
-keep class com.google.ads.** { *; }
-keep public class * extends android.content.ContentProvider { <init>(); }

# AndroidX Room / WorkManager / Startup (R8 fullMode reflection keep rules for AdMob & WorkManager)
-keep class * extends androidx.room.RoomDatabase { <init>(); *; }
-keep class androidx.room.** { *; }
-keep class androidx.work.** { *; }
-keep class * implements androidx.startup.Initializer { <init>(); *; }
