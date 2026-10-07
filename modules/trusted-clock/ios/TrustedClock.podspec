Pod::Spec.new do |s|
  s.name           = 'TrustedClock'
  s.version        = '1.0.0'
  s.summary        = 'Monotonic uptime and boot id for the trusted clock'
  s.author         = ''
  s.homepage       = 'https://github.com/leonardogutierrezh/suivi-terrain-mobile'
  s.license        = 'UNLICENSED'
  s.platforms      = { :ios => '16.4' }
  s.swift_version  = '5.9'
  s.source         = { git: '' }
  s.static_framework = true
  s.dependency 'ExpoModulesCore'
  s.source_files = "**/*.{h,m,swift}"
  s.pod_target_xcconfig = { 'DEFINES_MODULE' => 'YES' }
end
