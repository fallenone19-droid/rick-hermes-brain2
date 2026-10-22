package com.michaelhall.rick

import android.content.pm.PackageManager
import androidx.activity.ComponentActivity
import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.Robolectric
import org.robolectric.RobolectricTestRunner
import org.robolectric.RuntimeEnvironment
import org.robolectric.annotation.Config

/** The REAL fingerprint check, on a phone that has no lock: it answers "not confirmed" with a plain sentence and never throws; and the permission it needs is declared. */
@RunWith(RobolectricTestRunner::class)
@Config(sdk = [34])
class FingerprintTest {
    @Test fun aPhoneWithNoLockAnswersFalseWithAPlainSentenceAndDoesNotThrow() {
        val activity = Robolectric.buildActivity(ComponentActivity::class.java).setup().get()
        // The virtual phone has no fingerprint, face or screen lock enrolled.
        org.robolectric.shadow.api.Shadow.extract<org.robolectric.shadows.ShadowBiometricManager>(activity.getSystemService(android.hardware.biometrics.BiometricManager::class.java)).setCanAuthenticate(false)
        val said = mutableListOf<String>()
        val results = mutableListOf<Boolean>()
        Fingerprint.confirm(activity, "Stop everything", "Confirm", onUnavailable = { said += it }, onResult = { results += it })
        assertEquals(listOf(false), results)
        assertEquals(1, said.size)
        assertTrue(said[0], said[0] == Fingerprint.NO_LOCK || said[0] == Fingerprint.CHECK_FAILED)
        assertTrue("the sentence names the PC as the way out", said[0].contains("Command Center on the PC"))
    }

    @Test fun theAppDeclaresThePermissionTheCheckNeeds() {
        val app = RuntimeEnvironment.getApplication()
        val info = app.packageManager.getPackageInfo(app.packageName, PackageManager.GET_PERMISSIONS)
        val wanted = (info.requestedPermissions ?: emptyArray()).toList()
        assertTrue("USE_BIOMETRIC must be in the manifest, or the check throws on a real phone: $wanted", wanted.contains("android.permission.USE_BIOMETRIC"))
    }
}
