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
        android:icon="@mipmap/ic_launcher"
        android:roundIcon="@mipmap/ic_launcher"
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

class MainActivity : ComponentActivity() {
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        setContent { AppTheme { AppScreen() } }
    }
}
`,
  "app/src/main/kotlin/com/rickapp/app/AppScreen.kt": `package com.rickapp.app

import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.Check
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.ui.Modifier
import androidx.compose.ui.unit.dp

/** The real main screen, wired to the app's real data. MainActivity shows this one. */
@Composable
fun AppScreen() {
    HomeContent(greeting())
}

/**
 * The SAME screen drawn with made-up sample data and nothing that needs Android (no database, no ViewModel, no Context):
 * a picture of it is taken on the JVM and shown to the person who asked. Keep it callable with NO arguments.
 */
@Composable
fun AppPreview() {
    HomeContent(greeting())
}

/** A screen is a plain function of what it shows (state in, events out), so both AppScreen and AppPreview can draw it. */
@Composable
fun HomeContent(message: String) {
    AppScaffold(title = "App") { padding: PaddingValues ->
        Column(Modifier.padding(padding).padding(16.dp), verticalArrangement = Arrangement.spacedBy(16.dp)) {
            SectionTitle("Welcome")
            AppCard { Text(message, style = androidx.compose.material3.MaterialTheme.typography.bodyLarge) }
            EmptyState(Icons.Filled.Check, "Nothing here yet", "Add your first item to get started.")
        }
    }
}

/** Keep logic in plain functions like this one (no Android types) so JVM unit tests can check it. */
fun greeting(): String = "Hello"
`,
  "app/src/main/kotlin/com/rickapp/app/AppTheme.kt": `package com.rickapp.app

import androidx.compose.foundation.isSystemInDarkTheme
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ColumnScope
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.background
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.filled.ArrowBack
import androidx.compose.material.icons.filled.Add
import androidx.compose.material3.Card
import androidx.compose.material3.CardDefaults
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Scaffold
import androidx.compose.material3.Shapes
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.material3.TopAppBar
import androidx.compose.material3.TopAppBarDefaults
import androidx.compose.material3.Typography
import androidx.compose.material3.darkColorScheme
import androidx.compose.material3.lightColorScheme
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp

/*
 * The app's look. Every screen is built from this kit so the whole app looks designed and consistent:
 *   AppTheme { ... }            colors (light + dark), rounded shapes, type scale. Change the colors below to give the app its own identity.
 *   AppScaffold(title) { pad -> }  top bar, optional back arrow, optional floating button (onAdd), optional bottom bar (bottomBar), screen background.
 *   AppCard { }                 a rounded card for each item or group.
 *   SectionTitle("...")         a small heading above a group.
 *   EmptyState(icon, title, hint)  what a list shows when it has nothing yet.
 */
private val LightColors = lightColorScheme(
    primary = Color(0xFF3F51B5), onPrimary = Color.White,
    primaryContainer = Color(0xFFE0E4FF), onPrimaryContainer = Color(0xFF0E1A5C),
    secondary = Color(0xFF00897B), onSecondary = Color.White,
    secondaryContainer = Color(0xFFCDEFEA), onSecondaryContainer = Color(0xFF00201C),
    background = Color(0xFFF6F7FB), onBackground = Color(0xFF1B1B1F),
    surface = Color.White, onSurface = Color(0xFF1B1B1F),
    surfaceVariant = Color(0xFFE6E7F2), onSurfaceVariant = Color(0xFF45464F),
    error = Color(0xFFBA1A1A),
)

private val DarkColors = darkColorScheme(
    primary = Color(0xFFB7C0FF), onPrimary = Color(0xFF1A2475),
    primaryContainer = Color(0xFF2D3A94), onPrimaryContainer = Color(0xFFE0E4FF),
    secondary = Color(0xFF7FD6CB), onSecondary = Color(0xFF00382F),
    secondaryContainer = Color(0xFF005046), onSecondaryContainer = Color(0xFFCDEFEA),
    background = Color(0xFF121317), onBackground = Color(0xFFE4E2E6),
    surface = Color(0xFF1B1C21), onSurface = Color(0xFFE4E2E6),
    surfaceVariant = Color(0xFF2C2D36), onSurfaceVariant = Color(0xFFC6C6D0),
    error = Color(0xFFFFB4AB),
)

private val AppTypography = Typography(
    headlineMedium = TextStyle(fontWeight = FontWeight.Bold, fontSize = 28.sp, lineHeight = 34.sp),
    titleLarge = TextStyle(fontWeight = FontWeight.SemiBold, fontSize = 22.sp, lineHeight = 28.sp),
    titleMedium = TextStyle(fontWeight = FontWeight.SemiBold, fontSize = 16.sp, lineHeight = 22.sp),
    bodyLarge = TextStyle(fontSize = 16.sp, lineHeight = 24.sp),
    bodyMedium = TextStyle(fontSize = 14.sp, lineHeight = 20.sp),
    labelLarge = TextStyle(fontWeight = FontWeight.Medium, fontSize = 14.sp, lineHeight = 20.sp),
)

private val AppShapes = Shapes(
    small = RoundedCornerShape(10.dp),
    medium = RoundedCornerShape(16.dp),
    large = RoundedCornerShape(24.dp),
)

@Composable
fun AppTheme(dark: Boolean = isSystemInDarkTheme(), content: @Composable () -> Unit) {
    MaterialTheme(colorScheme = if (dark) DarkColors else LightColors, typography = AppTypography, shapes = AppShapes) {
        Surface(Modifier.fillMaxSize(), color = MaterialTheme.colorScheme.background, content = content)
    }
}

@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun AppScaffold(
    title: String,
    onBack: (() -> Unit)? = null,
    onAdd: (() -> Unit)? = null,
    bottomBar: @Composable () -> Unit = {},
    content: @Composable (PaddingValues) -> Unit,
) {
    Scaffold(
        containerColor = MaterialTheme.colorScheme.background,
        bottomBar = bottomBar,
        topBar = {
            TopAppBar(
                title = { Text(title, style = MaterialTheme.typography.titleLarge) },
                navigationIcon = {
                    if (onBack != null) {
                        IconButton(onClick = onBack) { Icon(Icons.AutoMirrored.Filled.ArrowBack, contentDescription = "Back") }
                    }
                },
                colors = TopAppBarDefaults.topAppBarColors(
                    containerColor = MaterialTheme.colorScheme.primary,
                    titleContentColor = MaterialTheme.colorScheme.onPrimary,
                    navigationIconContentColor = MaterialTheme.colorScheme.onPrimary,
                ),
            )
        },
        floatingActionButton = {
            if (onAdd != null) {
                androidx.compose.material3.FloatingActionButton(onClick = onAdd, containerColor = MaterialTheme.colorScheme.secondary, contentColor = MaterialTheme.colorScheme.onSecondary) {
                    Icon(Icons.Filled.Add, contentDescription = "Add")
                }
            }
        },
        content = content,
    )
}

@Composable
fun AppCard(modifier: Modifier = Modifier, content: @Composable ColumnScope.() -> Unit) {
    Card(
        modifier = modifier.fillMaxWidth(),
        shape = MaterialTheme.shapes.medium,
        colors = CardDefaults.cardColors(containerColor = MaterialTheme.colorScheme.surface),
        elevation = CardDefaults.cardElevation(defaultElevation = 2.dp),
    ) {
        Column(Modifier.padding(16.dp), verticalArrangement = Arrangement.spacedBy(6.dp), content = content)
    }
}

@Composable
fun SectionTitle(text: String) {
    Text(text, style = MaterialTheme.typography.titleMedium, color = MaterialTheme.colorScheme.primary)
}

@Composable
fun EmptyState(icon: ImageVector, title: String, hint: String) {
    Column(Modifier.fillMaxWidth().padding(vertical = 32.dp), horizontalAlignment = Alignment.CenterHorizontally) {
        Box(Modifier.size(72.dp).background(MaterialTheme.colorScheme.primaryContainer, CircleShape), contentAlignment = Alignment.Center) {
            Icon(icon, contentDescription = null, tint = MaterialTheme.colorScheme.onPrimaryContainer, modifier = Modifier.size(36.dp))
        }
        Spacer(Modifier.height(16.dp))
        Text(title, style = MaterialTheme.typography.titleMedium)
        Spacer(Modifier.height(4.dp))
        Text(hint, style = MaterialTheme.typography.bodyMedium, color = MaterialTheme.colorScheme.onSurfaceVariant, textAlign = TextAlign.Center)
    }
}
`,
  "app/src/test/kotlin/com/rickapp/app/ScreenshotTest.kt": `package com.rickapp.app

import app.cash.paparazzi.DeviceConfig
import app.cash.paparazzi.Paparazzi
import org.junit.Rule
import org.junit.Test

/** Draws AppPreview() on the JVM (no emulator) to a PNG. Run only by the host's picture step; do not delete or edit it. */
class ScreenshotTest {
    @get:Rule
    val paparazzi = Paparazzi(deviceConfig = DeviceConfig.PIXEL_5)

    @Test
    fun mainScreen() {
        paparazzi.snapshot { AppTheme { AppPreview() } }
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
  "app/src/main/res/drawable/ic_launcher_background.xml": `<?xml version="1.0" encoding="utf-8"?>
<vector xmlns:android="http://schemas.android.com/apk/res/android"
    android:width="108dp"
    android:height="108dp"
    android:viewportWidth="108"
    android:viewportHeight="108">
    <path android:fillColor="#3F51B5" android:pathData="M0,0h108v108h-108z" />
</vector>
`,
  "app/src/main/res/drawable/ic_launcher_foreground.xml": `<?xml version="1.0" encoding="utf-8"?>
<vector xmlns:android="http://schemas.android.com/apk/res/android"
    android:width="108dp"
    android:height="108dp"
    android:viewportWidth="108"
    android:viewportHeight="108">
    <path android:fillColor="#FFFFFF" android:pathData="M34,56L40,50L47,57L68,36L74,42L47,69Z" />
</vector>
`,
  "app/src/main/res/mipmap-anydpi-v26/ic_launcher.xml": `<?xml version="1.0" encoding="utf-8"?>
<adaptive-icon xmlns:android="http://schemas.android.com/apk/res/android">
    <background android:drawable="@drawable/ic_launcher_background" />
    <foreground android:drawable="@drawable/ic_launcher_foreground" />
</adaptive-icon>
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
