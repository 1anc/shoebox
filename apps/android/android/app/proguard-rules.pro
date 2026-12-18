# Add project specific ProGuard rules here.
# You can control the set of applied configuration files using the
# proguardFiles setting in build.gradle.
#
# For more details, see
#   http://developer.android.com/guide/developing/tools/proguard.html

# If your project uses WebView with JS, uncomment the following
# and specify the fully qualified class name to the JavaScript interface
# class:
#-keepclassmembers class fqcn.of.javascript.interface.for.webview {
#   public *;
#}

# Uncomment this to preserve the line number information for
# debugging stack traces.
#-keepattributes SourceFile,LineNumberTable

# If you keep the line number information, uncomment this to
# hide the original source file name.
#-renamesourcefileattribute SourceFile

# WorkManager creates the upload job by its class name.
-keep class app.shoebox.UploadWorker { <init>(...); }

# WorkManager keeps its list of jobs in a Room database, which Room creates
# through the database class's empty constructor. The shrinker removed that
# constructor, so the app crashed at start (build 7). Keep it.
-keep class * extends androidx.room.RoomDatabase { <init>(); }

# The save sheet's page calls these by name.
-keepclassmembers class app.shoebox.SaveSheet$Bridge {
    @android.webkit.JavascriptInterface <methods>;
}
