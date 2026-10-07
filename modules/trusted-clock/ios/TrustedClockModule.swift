import ExpoModulesCore
import Darwin

/// Time since boot that keeps running while the phone sleeps and that the user cannot change,
/// plus an identifier of the current boot. See src/lib/trusted-clock.ts.
public class TrustedClockModule: Module {
  public func definition() -> ModuleDefinition {
    Name("TrustedClock")

    Function("read") { () -> [String: Any] in
      // On Darwin, CLOCK_MONOTONIC includes time asleep (unlike CLOCK_UPTIME_RAW).
      let elapsedMs = Double(clock_gettime_nsec_np(CLOCK_MONOTONIC)) / 1_000_000
      return ["elapsedMs": elapsedMs, "bootId": Self.bootId()]
    }
  }

  /// Seconds of the kernel boot time. Changes after a restart (and if the wall clock is moved,
  /// which the server then treats as unproven: the safe side).
  private static func bootId() -> String {
    var boottime = timeval()
    var size = MemoryLayout<timeval>.size
    var mib: [Int32] = [CTL_KERN, KERN_BOOTTIME]
    if sysctl(&mib, 2, &boottime, &size, nil, 0) != 0 { return "unknown" }
    return "ios-\(boottime.tv_sec)"
  }
}
