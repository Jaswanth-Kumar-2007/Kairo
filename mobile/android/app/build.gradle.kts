plugins {
    id("com.android.application")
    id("kotlin-android")
    id("com.google.devtools.ksp")
    // The Flutter Gradle Plugin must be applied after the Android and Kotlin Gradle plugins.
    id("dev.flutter.flutter-gradle-plugin")
}

fun prop(name: String, default: String) = (project.findProperty(name) as String?) ?: default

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
        buildConfigField("boolean", "USE_EMULATORS", prop("kairo.useEmulators", "true"))
        buildConfigField("String", "EMULATOR_HOST", "\"" + prop("kairo.emulatorHost", "10.0.2.2") + "\"")
        buildConfigField("String", "FIREBASE_PROJECT_ID", "\"" + prop("kairo.firebase.projectId", "demo-kairo") + "\"")
        buildConfigField("String", "FIREBASE_APP_ID", "\"" + prop("kairo.firebase.appId", "1:000000000000:android:0000000000000000") + "\"")
        buildConfigField("String", "FIREBASE_API_KEY", "\"" + prop("kairo.firebase.apiKey", "demo-key") + "\"")
    }

    buildTypes {
        release {
            // Release signing is configured by the developer (key.properties is git-ignored).
            signingConfig = signingConfigs.getByName("debug")
            isMinifyEnabled = true
            proguardFiles(getDefaultProguardFile("proguard-android-optimize.txt"), "proguard-rules.pro")
        }
    }
    testOptions { unitTests { isReturnDefaultValues = true } }
}

flutter { source = "../.." }

dependencies {
    // Same BoM as the FlutterFire plugins, so native code and Dart share one Firestore/Auth instance.
    implementation(platform("com.google.firebase:firebase-bom:35.1.0"))
    implementation("com.google.firebase:firebase-firestore")
    implementation("com.google.firebase:firebase-auth")
    implementation("androidx.room:room-runtime:2.7.2")
    implementation("androidx.room:room-ktx:2.7.2")
    ksp("androidx.room:room-compiler:2.7.2")
    implementation("androidx.work:work-runtime-ktx:2.10.2")
    implementation("androidx.core:core-ktx:1.16.0")
    testImplementation("junit:junit:4.13.2")
    testImplementation("org.json:json:20240303")
}
