import java.util.Properties

plugins {
    alias(libs.plugins.android.application)
    alias(libs.plugins.kotlin.compose)
    alias(libs.plugins.kotlin.serialization)
    alias(libs.plugins.google.services) apply false
}
// Notifications need the person's own Firebase project; without its file the app builds and runs, just without them.
if (file("google-services.json").exists()) apply(plugin = "com.google.gms.google-services")

// The release key lives outside the repo: %USERPROFILE%\.tasmeer-android\signing.properties
// (storeFile, storePassword, keyAlias, keyPassword). android/signing.properties, which git ignores, wins when it exists.
val signingFile = rootProject.file("signing.properties").takeIf { it.isFile }
    ?: File(System.getProperty("user.home"), ".tasmeer-android/signing.properties")
val signing = Properties().apply { if (signingFile.isFile) signingFile.inputStream().use { load(it) } }
val signingKeys = listOf("storeFile", "storePassword", "keyAlias", "keyPassword")
val signingMissing = when {
    !signingFile.isFile -> "there is no $signingFile"
    signingKeys.any { signing.getProperty(it).isNullOrBlank() } ->
        "$signingFile has no " + signingKeys.filter { signing.getProperty(it).isNullOrBlank() }.joinToString()
    !File(signing.getProperty("storeFile")).isFile -> "the key file ${signing.getProperty("storeFile")} does not exist"
    else -> null
}

android {
    namespace = "app.tasmeer.multi"
    compileSdk = 37

    defaultConfig {
        applicationId = "app.tasmeer.multi"
        minSdk = 28
        targetSdk = 36
        versionCode = 11
        versionName = "1.5.5"
        testInstrumentationRunner = "androidx.test.runner.AndroidJUnitRunner"
    }
    signingConfigs {
        if (signingMissing == null) create("release") {
            storeFile = File(signing.getProperty("storeFile"))
            storePassword = signing.getProperty("storePassword")
            keyAlias = signing.getProperty("keyAlias")
            keyPassword = signing.getProperty("keyPassword")
        }
    }
    buildTypes {
        // -Ptm.minify: shrunk as the release is, but able to reach the mock host (mock-host/smoke.cjs)
        debug {
            buildConfigField("boolean", "LOCAL_HTTP", "true") // plain HTTP to 127.0.0.1 and 10.0.2.2, as src/debug/res/xml allows
            if (providers.gradleProperty("tm.minify").isPresent) {
                isMinifyEnabled = true
                isDebuggable = false
                proguardFiles(getDefaultProguardFile("proguard-android-optimize.txt"), "proguard-rules.pro")
            }
        }
        release {
            buildConfigField("boolean", "LOCAL_HTTP", "false")
            isMinifyEnabled = true
            isShrinkResources = true
            proguardFiles(getDefaultProguardFile("proguard-android-optimize.txt"), "proguard-rules.pro")
            signingConfig = signingConfigs.findByName("release")
        }
    }
    buildFeatures {
        compose = true
        buildConfig = true
    }
    compileOptions {
        sourceCompatibility = JavaVersion.VERSION_17
        targetCompatibility = JavaVersion.VERSION_17
    }
    androidResources { localeFilters += listOf("en", "hu") }
    lint {
        abortOnError = true
        warningsAsErrors = false
        checkReleaseBuilds = true
        error += listOf("MissingTranslation", "HardcodedText")
    }
}

// Without the key the release build stops with words, instead of quietly making an APK no phone installs.
tasks.matching { it.name == "validateSigningRelease" || it.name == "packageRelease" }.configureEach {
    val missing = signingMissing
    doFirst {
        if (missing != null) throw GradleException(
            "No signing key for the release APK: $missing. Run android\\make-key.ps1 once, or put your own key there. " +
                "The debug build (assembleDebug) needs no key."
        )
    }
}

dependencies {
    implementation(platform(libs.compose.bom))
    implementation(libs.compose.ui)
    implementation(libs.compose.material3)
    implementation(libs.activity.compose)
    implementation(libs.lifecycle.compose)
    implementation(libs.coroutines.android)
    implementation(libs.serialization.json)
    implementation(libs.okhttp)
    implementation(libs.firebase.messaging)
    implementation(libs.commonmark)
    implementation(libs.commonmark.tables)
    implementation(libs.commonmark.strikethrough)

    testImplementation(libs.junit)
    testImplementation(libs.coroutines.test)

    androidTestImplementation(platform(libs.compose.bom))
    androidTestImplementation(libs.compose.ui.test)
    androidTestImplementation(libs.test.runner)
    androidTestImplementation(libs.test.junit)
    debugImplementation(platform(libs.compose.bom))
    debugImplementation(libs.compose.ui.test.manifest)
}
