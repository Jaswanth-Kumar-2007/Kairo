import java.util.Properties

plugins {
    id("com.android.application")
    id("kotlin-android")
    id("com.google.devtools.ksp")
    // The Flutter Gradle Plugin must be applied after the Android and Kotlin Gradle plugins.
    id("dev.flutter.flutter-gradle-plugin")
}

fun prop(name: String, default: String) = (project.findProperty(name) as String?) ?: default

// Real Firebase options come from google-services.json (git-ignored, downloaded from the Firebase console).
// Debug builds keep using the local emulators unless -Pkairo.useEmulators=false; release builds always use the real project.
val gsJson = file("google-services.json").takeIf { it.exists() }?.let {
    @Suppress("UNCHECKED_CAST")
    groovy.json.JsonSlurper().parse(it) as Map<String, Any>
}
fun gs(pick: (Map<String, Any>) -> String?): String? = gsJson?.let { j ->
    @Suppress("UNCHECKED_CAST")
    val client = (j["client"] as List<Map<String, Any>>).firstOrNull { c ->
        ((c["client_info"] as Map<String, Any>)["android_client_info"] as Map<String, Any>)["package_name"] == "com.kairo.app"
    }
    val info = j["project_info"] as Map<String, Any>
    client?.let { c -> pick(mapOf("project" to info, "client" to c)) }
}
// CI has no google-services.json: it passes the same three public identifiers as KAIRO_FIREBASE_* environment variables.
fun env(n: String) = System.getenv(n)?.takeIf { it.isNotBlank() }
val realProjectId = gs { (it["project"] as Map<*, *>)["project_id"] as String? } ?: env("KAIRO_FIREBASE_PROJECT_ID")
val realAppId = gs { ((it["client"] as Map<*, *>)["client_info"] as Map<*, *>)["mobilesdk_app_id"] as String? } ?: env("KAIRO_FIREBASE_APP_ID")
val realApiKey = gs { (((it["client"] as Map<*, *>)["api_key"] as List<*>).first() as Map<*, *>)["current_key"] as String? } ?: env("KAIRO_FIREBASE_API_KEY")
val haveReal = realProjectId != null && realAppId != null && realApiKey != null
val debugUsesEmulators = prop("kairo.useEmulators", "true")
val playStoreBuild = env("KAIRO_PLAY_STORE_BUILD") == "true"
val uploadKey = Properties().apply {
    if (playStoreBuild) {
        val config = rootProject.file("key.properties")
        if (!config.isFile) throw GradleException("Play Store signing needs mobile/android/key.properties.")
        config.inputStream().use { load(it) }
    }
}
fun uploadKeyValue(name: String): String = uploadKey.getProperty(name)?.takeIf { it.isNotBlank() }
    ?: throw GradleException("Play Store signing is missing the $name property in key.properties.")

android {
    namespace = "com.kairo.app"
    compileSdk = flutter.compileSdkVersion
    ndkVersion = flutter.ndkVersion

    compileOptions {
        sourceCompatibility = JavaVersion.VERSION_17
        targetCompatibility = JavaVersion.VERSION_17
    }
    kotlinOptions { jvmTarget = JavaVersion.VERSION_17.toString() }
    buildFeatures { buildConfig = true }

    defaultConfig {
        applicationId = "com.kairo.app"
        minSdk = maxOf(flutter.minSdkVersion, 26)
        targetSdk = flutter.targetSdkVersion
        versionCode = flutter.versionCode
        versionName = flutter.versionName
        buildConfigField("boolean", "USE_EMULATORS", debugUsesEmulators)
        buildConfigField("String", "EMULATOR_HOST", "\"" + prop("kairo.emulatorHost", "10.0.2.2") + "\"")
        buildConfigField("String", "FIREBASE_PROJECT_ID", "\"" + (if (debugUsesEmulators == "false" && haveReal) realProjectId!! else prop("kairo.firebase.projectId", "demo-kairo")) + "\"")
        buildConfigField("String", "FIREBASE_APP_ID", "\"" + (if (debugUsesEmulators == "false" && haveReal) realAppId!! else prop("kairo.firebase.appId", "1:000000000000:android:0000000000000000")) + "\"")
        buildConfigField("String", "FIREBASE_API_KEY", "\"" + (if (debugUsesEmulators == "false" && haveReal) realApiKey!! else prop("kairo.firebase.apiKey", "demo-key")) + "\"")
    }

    signingConfigs {
        if (playStoreBuild) {
            create("playUpload") {
                storeFile = rootProject.file(uploadKeyValue("storeFile"))
                storePassword = uploadKeyValue("storePassword")
                keyAlias = uploadKeyValue("keyAlias")
                keyPassword = uploadKeyValue("keyPassword")
            }
        }
    }

    buildTypes {
        release {
            if (haveReal) {
                buildConfigField("boolean", "USE_EMULATORS", "false")
                buildConfigField("String", "FIREBASE_PROJECT_ID", "\"$realProjectId\"")
                buildConfigField("String", "FIREBASE_APP_ID", "\"$realAppId\"")
                buildConfigField("String", "FIREBASE_API_KEY", "\"$realApiKey\"")
            }
            // Keep signing compatible with the existing sideload APKs.
            signingConfig = signingConfigs.getByName(if (playStoreBuild) "playUpload" else "debug")
            isMinifyEnabled = true
            proguardFiles(getDefaultProguardFile("proguard-android-optimize.txt"), "proguard-rules.pro")
        }
    }
    testOptions { unitTests { isReturnDefaultValues = true } }
}

// A release APK built without the real Firebase project would point at the demo emulator and nobody could sign in. Refuse to build it.
gradle.taskGraph.whenReady {
    val buildingBundle = allTasks.any { it.name == "bundleRelease" }
    if (buildingBundle && !playStoreBuild) {
        throw GradleException("A release bundle needs KAIRO_PLAY_STORE_BUILD=true and the Play upload key.")
    }
    if (!haveReal && (buildingBundle || allTasks.any { it.name.contains("Release") && it.name.startsWith("assemble") })) {
        throw GradleException("Release build needs the Firebase project: add mobile/android/app/google-services.json or set KAIRO_FIREBASE_PROJECT_ID, KAIRO_FIREBASE_APP_ID and KAIRO_FIREBASE_API_KEY.")
    }
}

flutter { source = "../.." }

dependencies {
    // Same BoM as the FlutterFire plugins, so native code and Dart share one Firestore/Auth instance.
    implementation(platform("com.google.firebase:firebase-bom:35.1.0"))
    implementation("com.google.firebase:firebase-firestore")
    implementation("com.google.firebase:firebase-auth")
    implementation("com.google.firebase:firebase-messaging")
    implementation("androidx.room:room-runtime:2.7.2")
    implementation("androidx.room:room-ktx:2.7.2")
    ksp("androidx.room:room-compiler:2.7.2")
    implementation("androidx.work:work-runtime-ktx:2.10.2")
    implementation("androidx.core:core-ktx:1.16.0")
    testImplementation("junit:junit:4.13.2")
    testImplementation("org.json:json:20240303")
}
