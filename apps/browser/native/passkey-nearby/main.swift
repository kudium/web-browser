import CoreBluetooth
import Foundation

// Reports nearby passkey advertisements, one per line. It never connects to a
// device, and the advertisements are encrypted for the browser that shows the QR
// code. A separate process keeps Bluetooth off until the user asks for it.
final class Scanner: NSObject, CBCentralManagerDelegate {
    private let services = [CBUUID(string: "FFF9"), CBUUID(string: "FDE2")]
    private var manager: CBCentralManager!
    private var seen = Set<Data>()

    func start() {
        manager = CBCentralManager(
            delegate: self, queue: .main,
            options: [CBCentralManagerOptionShowPowerAlertKey: false])
    }

    func centralManagerDidUpdateState(_ central: CBCentralManager) {
        switch central.state {
        case .poweredOn:
            report("state on")
            // Service data may arrive without a matching advertised service, so
            // filter here. Duplicates are needed because data can arrive late.
            central.scanForPeripherals(
                withServices: nil,
                options: [CBCentralManagerScanOptionAllowDuplicatesKey: true])
        case .poweredOff: report("state off")
        case .unauthorized: report("state denied")
        case .unsupported: report("state unavailable")
        default: break
        }
    }

    func centralManager(
        _ central: CBCentralManager, didDiscover peripheral: CBPeripheral,
        advertisementData: [String: Any], rssi RSSI: NSNumber
    ) {
        guard
            let data = advertisementData[CBAdvertisementDataServiceDataKey]
                as? [CBUUID: Data]
        else { return }
        for service in services {
            guard let advert = data[service], advert.count == 20 else { continue }
            if seen.count > 512 { seen.removeAll() }
            if seen.insert(advert).inserted {
                report("advert " + advert.map { String(format: "%02x", $0) }.joined())
            }
        }
    }

    private func report(_ line: String) {
        FileHandle.standardOutput.write((line + "\n").data(using: .utf8)!)
    }
}

// Closing standard input ends the scan, so it cannot outlive the browser.
signal(SIGPIPE, SIG_DFL)
DispatchQueue.global().async {
    while !FileHandle.standardInput.availableData.isEmpty {}
    exit(0)
}
let scanner = Scanner()
scanner.start()
RunLoop.main.run()
