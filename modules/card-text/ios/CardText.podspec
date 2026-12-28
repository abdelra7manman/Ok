Pod::Spec.new do |s|
  s.name           = 'CardText'
  s.version        = '1.0.0'
  s.summary        = 'On-device text recognition for business cards'
  s.author         = 'Card Scan'
  s.homepage       = 'https://github.com/abdelra7manman/Ok'
  s.license        = 'Private'
  s.platforms      = { :ios => '16.4' }
  s.swift_version  = '5.9'
  s.source         = { git: '' }
  s.static_framework = true

  s.dependency 'ExpoModulesCore'
  s.frameworks = 'Vision'
  s.source_files = '**/*.swift'
  s.pod_target_xcconfig = { 'DEFINES_MODULE' => 'YES' }
end
