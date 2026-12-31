import java.util.Properties

// The system capture app: share target and Quick Settings tile, on the kit's sheet.
// AGP 9 has built-in Kotlin; the kotlin-android plugin must not be applied.
plugins {
    alias(libs.plugins.android.application)
    alias(libs.plugins.kotlin.compose)
}

val relay: String? = providers.gradleProperty("revision.relay").orNull

// The Play upload key (docs/releasing.md). Without it a release build is unsigned.
val keystoreProperties = rootProject.file("keystore/keystore.properties")
    .takeIf { it.exists() }
    ?.let { file -> Properties().apply { file.inputStream().use(::load) } }

// The Mac app's version is the one every capture client shows.
val marketingVersion = rootDir.parentFile.resolve("apple/FeedbackCapture/project.yml").readText()
    .let { Regex("""MARKETING_VERSION: "([0-9.]+)"""").find(it)?.groupValues?.get(1) }
    ?: error("MARKETING_VERSION not found in apple/FeedbackCapture/project.yml")

android {
    // The code's package, older than the application id.
    namespace = "com.artifact.feedback.capture"
    compileSdk = 36

    defaultConfig {
        applicationId = "com.artifact.revision"
        // 29: the first API with the mediaProjection foreground service type.
        minSdk = 29
        targetSdk = 36
        // scripts/release.sh passes main's commit count.
        versionCode = providers.gradleProperty("versionCode").orNull?.toInt() ?: 1
        versionName = marketingVersion
        // The relay this build uses. Override it: ./gradlew -Prevision.relay=https://review.example.com
        buildConfigField("String", "RELAY_URL", "\"${relay ?: "http://127.0.0.1:8787"}\"")
    }

    signingConfigs {
        if (keystoreProperties != null) {
            create("release") {
                storeFile = rootProject.file(keystoreProperties.getProperty("storeFile"))
                storePassword = keystoreProperties.getProperty("storePassword")
                keyAlias = keystoreProperties.getProperty("keyAlias")
                keyPassword = keystoreProperties.getProperty("keyPassword")
            }
        }
    }

    buildTypes {
        debug {
            // The stub relay on the host: android/capture/stub/stub_relay.py --port 8821.
            buildConfigField("String", "RELAY_URL", "\"${relay ?: "http://10.0.2.2:8821"}\"")
        }
        release {
            isMinifyEnabled = false
            signingConfig = signingConfigs.findByName("release")
        }
    }

    buildFeatures {
        compose = true
        buildConfig = true
    }
}

kotlin {
    jvmToolchain(21)
}

dependencies {
    implementation(project(":revision"))
    implementation(libs.kotlinx.coroutines.android)

    val composeBom = platform(libs.androidx.compose.bom)
    implementation(composeBom)
    implementation(libs.androidx.activity.compose)
    implementation(libs.androidx.compose.ui)
    implementation(libs.androidx.compose.foundation)
    implementation(libs.androidx.compose.material3)
    implementation(libs.androidx.compose.material.icons.core)
}
