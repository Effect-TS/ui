Pod::Spec.new do |s|
  s.name = 'TasksViews'
  s.version = '0.0.0'
  s.summary = 'Native views of the Tasks example'
  s.homepage = 'https://github.com/Effect-TS/ui'
  s.license = 'MIT'
  s.author = 'Effect'
  s.source = { :path => '.' }
  s.platform = :osx, '14.0'
  s.source_files = '*.mm'
  install_modules_dependencies(s)
end
