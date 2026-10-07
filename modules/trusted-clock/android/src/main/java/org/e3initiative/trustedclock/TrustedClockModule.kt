package org.e3initiative.trustedclock

import android.os.SystemClock
import android.provider.Settings
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition

/** Time since boot that keeps running in deep sleep and cannot be changed by the user, plus the boot count. */
class TrustedClockModule : Module() {
  override fun definition() = ModuleDefinition {
    Name("TrustedClock")

    Function("read") {
      val bootCount = try {
        Settings.Global.getInt(appContext.reactContext?.contentResolver, Settings.Global.BOOT_COUNT)
      } catch (e: Exception) {
        -1
      }
      mapOf(
        // elapsedRealtime counts deep sleep, unlike uptimeMillis.
        "elapsedMs" to SystemClock.elapsedRealtime().toDouble(),
        "bootId" to "android-$bootCount",
      )
    }
  }
}
