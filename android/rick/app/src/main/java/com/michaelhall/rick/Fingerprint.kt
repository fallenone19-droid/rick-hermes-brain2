package com.michaelhall.rick

import android.app.Activity
import android.hardware.biometrics.BiometricManager
import android.hardware.biometrics.BiometricPrompt
import android.os.CancellationSignal

/**
 * Asks for the phone's fingerprint or face (or the screen lock when none is set up) before the STOP button does anything.
 * Uses the framework prompt, so it needs no extra library. [onResult] is called once, on the main thread: true only when the person really passed it.
 * A phone that has no lock at all cannot confirm, so it answers false and says why through [onUnavailable]: the button never acts unconfirmed.
 */
object Fingerprint {
    private const val AUTHENTICATORS = BiometricManager.Authenticators.BIOMETRIC_STRONG or BiometricManager.Authenticators.DEVICE_CREDENTIAL

    fun available(activity: Activity): Boolean =
        activity.getSystemService(BiometricManager::class.java)?.canAuthenticate(AUTHENTICATORS) == BiometricManager.BIOMETRIC_SUCCESS

    fun confirm(activity: Activity, title: String, subtitle: String, onUnavailable: (String) -> Unit, onResult: (Boolean) -> Unit) {
        if (!available(activity)) {
            onUnavailable("This phone has no fingerprint, face or screen lock set up, so Stop cannot be confirmed here. Use the Command Center on the PC.")
            onResult(false)
            return
        }
        val prompt = BiometricPrompt.Builder(activity)
            .setTitle(title)
            .setSubtitle(subtitle)
            .setAllowedAuthenticators(AUTHENTICATORS)
            .build()
        prompt.authenticate(CancellationSignal(), activity.mainExecutor, object : BiometricPrompt.AuthenticationCallback() {
            override fun onAuthenticationSucceeded(result: BiometricPrompt.AuthenticationResult?) = onResult(true)
            override fun onAuthenticationError(errorCode: Int, errString: CharSequence?) = onResult(false)
        })
    }
}
