import CoreLocation
import Foundation
import MapKit
import UIKit
import UserNotifications

/// 4.6: reminders for a place ("remind me to buy milk when I get home / when I'm near Tesco"), and every time you get
/// home a one-tap "Turn on my PC". iOS shows them as you arrive, even with the app closed.
@MainActor
final class Geo: NSObject, CLLocationManagerDelegate {
    static let shared = Geo()
    static let homeCategory = "atlas.home"
    private let manager = CLLocationManager()
    private var waiters: [(CLLocation?) -> Void] = []

    override init() {
        super.init()
        manager.delegate = self
    }

    /// Where the phone is now (asks for permission the first time).
    func here() async -> CLLocation? {
        let status = manager.authorizationStatus
        if status == .notDetermined {
            manager.requestWhenInUseAuthorization()
            try? await Task.sleep(nanoseconds: 4_000_000_000)
        }
        guard manager.authorizationStatus == .authorizedWhenInUse || manager.authorizationStatus == .authorizedAlways else { return nil }
        return await withCheckedContinuation { (c: CheckedContinuation<CLLocation?, Never>) in
            waiters.append { c.resume(returning: $0) }
            manager.requestLocation()
        }
    }

    nonisolated func locationManager(_ manager: CLLocationManager, didUpdateLocations locations: [CLLocation]) {
        let loc = locations.last
        Task { @MainActor in self.flush(loc) }
    }

    nonisolated func locationManager(_ manager: CLLocationManager, didFailWithError error: Error) {
        Task { @MainActor in self.flush(nil) }
    }

    private func flush(_ loc: CLLocation?) {
        let w = waiters
        waiters = []
        w.forEach { $0(loc) }
    }

    /// "Set home here": this spot becomes home, and arriving home offers to turn on the PC.
    func setHome() async -> Bool {
        guard let loc = await here() else { return false }
        UserDefaults.standard.set(loc.coordinate.latitude, forKey: "atlas.homeLat")
        UserDefaults.standard.set(loc.coordinate.longitude, forKey: "atlas.homeLon")
        scheduleHomeArrival(loc.coordinate)
        watchLeaving()
        return true
    }

    // ---------------------------------------------------------------- leaving home (4.12)
    private var leavingOn: Bool { UserDefaults.standard.object(forKey: "atlas.leaving") as? Bool ?? true }

    func setLeaving(_ on: Bool) {
        UserDefaults.standard.set(on, forKey: "atlas.leaving")
        watchLeaving()
    }

    /// Watches the edge of home (iOS does it, with almost no battery): on the way out the PC is told.
    func watchLeaving() {
        for region in manager.monitoredRegions where region.identifier == "atlas.home.leave" {
            manager.stopMonitoring(for: region)
        }
        guard leavingOn, let c = home, CLLocationManager.isMonitoringAvailable(for: CLCircularRegion.self) else { return }
        if manager.authorizationStatus != .authorizedAlways {
            manager.requestAlwaysAuthorization()
        }
        let region = CLCircularRegion(center: c, radius: 150, identifier: "atlas.home.leave")
        region.notifyOnEntry = false
        region.notifyOnExit = true
        manager.startMonitoring(for: region)
    }

    nonisolated func locationManager(_ manager: CLLocationManager, didExitRegion region: CLRegion) {
        guard region.identifier == "atlas.home.leave" else { return }
        Task { @MainActor in await self.left() }
    }

    private func left() async {
        job = UIApplication.shared.beginBackgroundTask(withName: "leaving home") {
            Task { @MainActor in Geo.shared.endJob() }
        }
        for attempt in 0..<3 {   // the phone is just moving from Wi-Fi to mobile data
            if attempt > 0 { try? await Task.sleep(nanoseconds: 5_000_000_000) }
            if let data = try? await PCLink.shared.request("/api/left", body: [:], timeout: 6) {
                let reply = (try? JSONSerialization.jsonObject(with: data)) as? [String: Any]
                if let text = reply?["text"] as? String, !text.isEmpty {
                    Notifier.shared.show(title: "ATLAS", body: text)
                }
                break
            }
        }
        endJob()
    }

    private var job = UIBackgroundTaskIdentifier.invalid

    private func endJob() {
        guard job != .invalid else { return }
        UIApplication.shared.endBackgroundTask(job)
        job = .invalid
    }

    var home: CLLocationCoordinate2D? {
        let d = UserDefaults.standard
        guard d.object(forKey: "atlas.homeLat") != nil else { return nil }
        return CLLocationCoordinate2D(latitude: d.double(forKey: "atlas.homeLat"), longitude: d.double(forKey: "atlas.homeLon"))
    }

    private func scheduleHomeArrival(_ c: CLLocationCoordinate2D) {
        let region = CLCircularRegion(center: c, radius: 150, identifier: "atlas.home.arrive")
        region.notifyOnEntry = true
        region.notifyOnExit = false
        let content = UNMutableNotificationContent()
        content.title = "Welcome home"
        content.body = "Turn on your PC so ATLAS is ready?"
        content.categoryIdentifier = Geo.homeCategory
        content.sound = .default
        let trigger = UNLocationNotificationTrigger(region: region, repeats: true)
        UNUserNotificationCenter.current().add(UNNotificationRequest(identifier: "atlas.geo.home", content: content, trigger: trigger)) { _ in }
    }

    /// Replaces every place reminder: [{id, place ("home" or a place to look up near you), text}]. Returns the ids placed.
    func replace(_ items: [[String: Any]]) async -> [String] {
        let center = UNUserNotificationCenter.current()
        let pending = await center.pendingNotificationRequests()
        center.removePendingNotificationRequests(withIdentifiers: pending.map { $0.identifier }.filter { $0.hasPrefix("atlas.geo.r.") })
        var placed: [String] = []
        var near: CLLocation?
        for item in items.prefix(15) {
            guard let id = item["id"] as? String, let place = item["place"] as? String, let text = item["text"] as? String else { continue }
            var coord: CLLocationCoordinate2D?
            if place.lowercased() == "home" {
                coord = home
            } else {
                if near == nil { near = await here() }
                let req = MKLocalSearch.Request()
                req.naturalLanguageQuery = place
                if let n = near { req.region = MKCoordinateRegion(center: n.coordinate, latitudinalMeters: 30000, longitudinalMeters: 30000) }
                if let resp = try? await MKLocalSearch(request: req).start() {
                    let items = resp.mapItems
                    let best = near == nil ? items.first : items.min(by: {
                        CLLocation(latitude: $0.placemark.coordinate.latitude, longitude: $0.placemark.coordinate.longitude).distance(from: near!) <
                        CLLocation(latitude: $1.placemark.coordinate.latitude, longitude: $1.placemark.coordinate.longitude).distance(from: near!)
                    })
                    coord = best?.placemark.coordinate
                }
            }
            guard let c = coord else { continue }
            let region = CLCircularRegion(center: c, radius: place.lowercased() == "home" ? 150 : 200, identifier: "atlas.geo.r." + id)
            region.notifyOnEntry = true
            region.notifyOnExit = false
            let content = UNMutableNotificationContent()
            content.title = place.lowercased() == "home" ? "You're home" : "Near \(place)"
            content.body = text
            content.sound = .default
            try? await center.add(UNNotificationRequest(identifier: "atlas.geo.r." + id, content: content,
                                                        trigger: UNLocationNotificationTrigger(region: region, repeats: false)))
            placed.append(id)
        }
        return placed
    }
}
