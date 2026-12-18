/**
 * The Android starter project (Michael, 2026-12-18). A new Android build does NOT start from an empty folder: it starts from this
 * minimal Jetpack Compose app, which is known to build with no network from the dependency cache this machine already has
 * (measured: tests + debug APK in about 30 seconds). The model adds screens and logic on top; it may only use the libraries listed
 * in app/build.gradle.kts, because anything else cannot be downloaded. Written as strings so it ships inside the bundle.
 */
export const ANDROID_TEMPLATE_PACKAGE = "com.rickapp.app";
export const ANDROID_TEMPLATE_LIBRARIES = ["androidx.compose.ui", "androidx.compose.foundation (layouts, lazy lists, KeyboardOptions)", "androidx.compose.material3", "material-icons-core (Icons.Filled.Add, Delete, Check and the other core icons only)", "androidx.activity:activity-compose", "androidx.core:core-ktx", "okhttp 4.12", "junit 4.13.2 and org.json (tests)"];

export const ANDROID_TEMPLATE: Record<string, string> = {
  "app/build.gradle.kts": `plugins {
    id("com.android.application")
    id("org.jetbrains.kotlin.android")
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
    buildFeatures {
        compose = true
    }
    composeOptions {
        kotlinCompilerExtensionVersion = "1.5.15"
    }
}

// ONLY these libraries are available: the build has no network and resolves from a fixed offline cache.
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
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable

class MainActivity : ComponentActivity() {
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        setContent { MaterialTheme { Greeting(greeting()) } }
    }
}

/** Keep logic in plain functions like this one (no Android types) so JVM unit tests can check it. */
fun greeting(): String = "Hello"

@Composable
fun Greeting(text: String) {
    Text(text)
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
