/**
 * The Android starter project (Michael, 2026-12-18). A new Android build does NOT start from an empty folder: it starts from this
 * minimal Jetpack Compose app, which is known to build with no network from the dependency cache this machine already has
 * (measured: tests + debug APK in about 30 seconds). The model adds screens and logic on top; it may only use the libraries listed
 * in app/build.gradle.kts, because anything else cannot be downloaded. Written as strings so it ships inside the bundle.
 */
export const ANDROID_TEMPLATE_PACKAGE = "com.rickapp.app";
export const ANDROID_TEMPLATE_LIBRARIES = ["androidx.compose.ui", "androidx.compose.foundation (layouts, lazy lists, KeyboardOptions)", "androidx.compose.material3", "material-icons-core (Icons.Filled.Add, Delete, Check and the other core icons only)", "androidx.activity:activity-compose", "androidx.core:core-ktx", "okhttp 4.12", "junit 4.13.2 and org.json (tests)"];

/**
 * Libraries that are in the offline cache but NOT in the starter's dependency list, because most apps do not need them and each one
 * costs build time. The model adds exactly the lines it needs to app/build.gradle.kts (and nothing else there). Every line below is
 * built offline by a test (android.test.ts), so a version here is a version that resolves. All Apache-2.0 (Michael's license rule).
 */
export type OptionalLibrary = { name: string; use: string; lines: string[]; plugin?: string };
export const ANDROID_OPTIONAL_LIBRARIES: OptionalLibrary[] = [
  { name: "navigation", use: "screens with a back stack (NavHost, rememberNavController)", lines: ['implementation("androidx.navigation:navigation-compose:2.8.0")'] },
  { name: "viewmodel", use: "ViewModel, viewModel(), collectAsStateWithLifecycle", lines: ['implementation("androidx.lifecycle:lifecycle-viewmodel-compose:2.8.6")', 'implementation("androidx.lifecycle:lifecycle-runtime-compose:2.8.6")'] },
  {
    name: "room",
    use: "a real on-device database (@Entity, @Dao, @Database, suspend queries)",
    lines: ['implementation("androidx.room:room-runtime:2.6.1")', 'implementation("androidx.room:room-ktx:2.6.1")', 'ksp("androidx.room:room-compiler:2.6.1")'],
    plugin: 'id("com.google.devtools.ksp")',
  },
  { name: "datastore", use: "small saved settings (Preferences DataStore)", lines: ['implementation("androidx.datastore:datastore-preferences:1.1.1")'] },
  { name: "coil", use: "loading and showing images from a URL (AsyncImage)", lines: ['implementation("io.coil-kt:coil-compose:2.7.0")'] },
  { name: "coroutines-test", use: "unit-testing suspend functions (runTest)", lines: ['testImplementation("org.jetbrains.kotlinx:kotlinx-coroutines-test:1.8.1")'] },
];

export const ANDROID_TEMPLATE: Record<string, string> = {
  "app/build.gradle.kts": `plugins {
    id("com.android.application")
    id("org.jetbrains.kotlin.android")
    id("app.cash.paparazzi")
}

// The screen picture (ScreenshotTest) is taken by a separate Gradle run with -Pshots, so a screen that cannot be drawn on the JVM never fails the real build.
tasks.withType<Test>().configureEach {
    if (!project.hasProperty("shots")) exclude("**/ScreenshotTest*")
}

android {
    namespace = "com.rickapp.app"
    compileSdk = 34
    testOptions { unitTests { isIncludeAndroidResources = true } }

    defaultConfig {
        applicationId = "com.rickapp.app"
        minSdk = 31
        targetSdk = 34
        versionCode = 1
        versionName = "1"
    }

    compileOptions {
        sourceCompatibility = JavaVersion.VERSION_17
        targetCompatibility = JavaVersion.VERSION_17
    }
    kotlinOptions {
        jvmTarget = "17"
    }
    // Compressed dex in the APK: with the libraries above it is 10 MB instead of 58 MB (fits a chat attachment); debug builds only need it to install.
    packaging { dex { useLegacyPackaging = true } }
    buildFeatures {
        compose = true
    }
    composeOptions {
        kotlinCompilerExtensionVersion = "1.5.15"
    }
}

// ONLY these libraries are available: the build has no network and resolves from a fixed offline cache.
// More (navigation, viewmodel, room, datastore, coil) can be added: see ANDROID_OPTIONAL_LIBRARIES for the exact lines.
dependencies {
    val composeBom = platform("androidx.compose:compose-bom:2024.09.02")
    implementation(composeBom)
    implementation("androidx.activity:activity-compose:1.9.2")
    implementation("androidx.compose.ui:ui")
    implementation("androidx.compose.material3:material3")
    implementation("androidx.core:core-ktx:1.13.1")
    implementation("androidx.compose.foundation:foundation")
    implementation("androidx.compose.material:material-icons-core")
    implementation("com.squareup.okhttp3:okhttp:4.12.0")
    testImplementation("junit:junit:4.13.2")
    testImplementation("org.json:json:20240303")
}
`,
  "app/src/main/AndroidManifest.xml": `<?xml version="1.0" encoding="utf-8"?>
<manifest xmlns:android="http://schemas.android.com/apk/res/android">
    <uses-permission android:name="android.permission.INTERNET" />
    <application
        android:label="App"
        android:theme="@android:style/Theme.Material.Light.NoActionBar">
        <activity
            android:name=".MainActivity"
            android:exported="true">
            <intent-filter>
                <action android:name="android.intent.action.MAIN" />
                <category android:name="android.intent.category.LAUNCHER" />
            </intent-filter>
        </activity>
    </application>
</manifest>
`,
  "app/src/main/kotlin/com/rickapp/app/MainActivity.kt": `package com.rickapp.app

import android.os.Bundle
import androidx.activity.ComponentActivity
import androidx.activity.compose.setContent
import androidx.compose.material3.MaterialTheme

class MainActivity : ComponentActivity() {
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        setContent { MaterialTheme { AppScreen() } }
    }
}
`,
  "app/src/main/kotlin/com/rickapp/app/AppScreen.kt": `package com.rickapp.app

import androidx.compose.material3.Text
import androidx.compose.runtime.Composable

/** The app's main screen. Keep it callable with NO arguments: a picture of it is taken for the person who asked for the app. */
@Composable
fun AppScreen() {
    Greeting(greeting())
}

/** Keep logic in plain functions like this one (no Android types) so JVM unit tests can check it. */
fun greeting(): String = "Hello"

@Composable
fun Greeting(text: String) {
    Text(text)
}
`,
  "app/src/test/kotlin/com/rickapp/app/ScreenshotTest.kt": `package com.rickapp.app

import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Surface
import androidx.compose.ui.Modifier
import app.cash.paparazzi.DeviceConfig
import app.cash.paparazzi.Paparazzi
import org.junit.Rule
import org.junit.Test

/** Draws AppScreen() on the JVM (no emulator) to a PNG. Run only by the host's picture step; do not delete or edit it. */
class ScreenshotTest {
    @get:Rule
    val paparazzi = Paparazzi(deviceConfig = DeviceConfig.PIXEL_5)

    @Test
    fun mainScreen() {
        paparazzi.snapshot { MaterialTheme { Surface(Modifier.fillMaxSize()) { AppScreen() } } }
    }
}
`,
  "app/src/test/kotlin/com/rickapp/app/GreetingTest.kt": `package com.rickapp.app

import org.junit.Assert.assertEquals
import org.junit.Test

class GreetingTest {
    @Test
    fun greetingSaysHello() {
        assertEquals("Hello", greeting())
    }
}
`,
  "build.gradle.kts": `plugins {
    id("com.android.application") version "8.5.2" apply false
    id("org.jetbrains.kotlin.android") version "1.9.25" apply false
    id("com.google.devtools.ksp") version "1.9.25-1.0.20" apply false
    id("app.cash.paparazzi") version "1.3.4" apply false
}
`,
  "gradle.properties": `org.gradle.jvmargs=-Xmx2g -Dfile.encoding=UTF-8
android.useAndroidX=true
kotlin.code.style=official
android.nonTransitiveRClass=true
`,
  "settings.gradle.kts": `pluginManagement {
    repositories {
        google()
        mavenCentral()
        gradlePluginPortal()
    }
}
dependencyResolutionManagement {
    repositoriesMode.set(RepositoriesMode.FAIL_ON_PROJECT_REPOS)
    repositories {
        google()
        mavenCentral()
    }
}
rootProject.name = "RickApp"
include(":app")
`,
};
