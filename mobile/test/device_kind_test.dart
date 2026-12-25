import 'package:flutter_test/flutter_test.dart';
import 'package:kairo/ui/settings.dart';

void main() {
  test('devices are grouped by app, not by raw name', () {
    expect(deviceKind({'platform': 'android', 'name': 'Android app'}), 'android');
    expect(deviceKind({'platform': 'android', 'name': 'Pixel 8'}), 'android');
    expect(deviceKind({'platform': 'web', 'name': 'Windows app'}), 'windows');
    expect(deviceKind({'platform': 'web', 'name': 'Desktop app'}), 'windows');
    expect(deviceKind({'platform': 'web', 'name': 'Linux app'}), 'linux');
    expect(deviceKind({'platform': 'web', 'name': 'Website (Chrome)'}), 'web');
    expect(deviceKind({'platform': 'web', 'name': 'Browser extension'}), 'extension');
    expect(deviceKind({'platform': 'web', 'name': 'Mozilla/5.0 ...'}), 'other');
  });
}
