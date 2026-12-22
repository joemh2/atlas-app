import SwiftUI
import WidgetKit

/// ATLAS on the Home Screen and Lock Screen: what's next, the weather, whether the PC is on, and one tap to talk.
struct WidgetInfo {
    var nextTitle = ""
    var nextAt: Date?
    var temp = ""
    var sky = ""
    var pcOnline = false
    var name = "ATLAS"

    static func load() -> WidgetInfo {
        var info = WidgetInfo()
        guard let defaults = SharedGroup.defaults,
              let data = defaults.data(forKey: "widget"),
              let object = try? JSONSerialization.jsonObject(with: data) as? [String: Any] else {
            return info
        }
        info.nextTitle = object["next"] as? String ?? ""
        if let ms = object["nextAt"] as? Double, ms > 0 {
            info.nextAt = Date(timeIntervalSince1970: ms / 1000)
        }
        info.temp = object["temp"] as? String ?? ""
        info.sky = object["sky"] as? String ?? ""
        info.pcOnline = object["pc"] as? Bool ?? false
        if let name = object["name"] as? String, !name.isEmpty {
            info.name = name
        }
        return info
    }

    var hasNext: Bool {
        guard let at = nextAt else { return false }
        return !nextTitle.isEmpty && at > Date()
    }
}

struct AtlasEntry: TimelineEntry {
    let date: Date
    let info: WidgetInfo
}

struct AtlasProvider: TimelineProvider {
    func placeholder(in context: Context) -> AtlasEntry {
        AtlasEntry(date: Date(), info: WidgetInfo(nextTitle: "Dentist", nextAt: Date().addingTimeInterval(5400),
                                                  temp: "9°", sky: "Cloudy", pcOnline: true, name: "ATLAS"))
    }

    func getSnapshot(in context: Context, completion: @escaping (AtlasEntry) -> Void) {
        completion(context.isPreview ? placeholder(in: context) : AtlasEntry(date: Date(), info: WidgetInfo.load()))
    }

    func getTimeline(in context: Context, completion: @escaping (Timeline<AtlasEntry>) -> Void) {
        let now = Date()
        let info = WidgetInfo.load()
        var entries = [AtlasEntry(date: now, info: info)]
        if let at = info.nextAt, at > now {
            // once the next thing has happened, stop showing it
            var after = info
            after.nextTitle = ""
            after.nextAt = nil
            entries.append(AtlasEntry(date: at.addingTimeInterval(60), info: after))
        }
        completion(Timeline(entries: entries, policy: .after(now.addingTimeInterval(30 * 60))))
    }
}

struct AtlasWidgetView: View {
    @Environment(\.widgetFamily) var family
    let entry: AtlasEntry

    private let accent = Color(red: 0.27, green: 0.88, blue: 1.0)

    var body: some View {
        content
            .widgetURL(URL(string: "atlasapp://talk"))
            .atlasBackground(family)
    }

    @ViewBuilder
    private var content: some View {
        switch family {
        case .accessoryInline:
            if entry.info.hasNext, let at = entry.info.nextAt {
                Text("\(entry.info.nextTitle) \(at, style: .time)")
            } else {
                Text(entry.info.temp.isEmpty ? entry.info.name : "\(entry.info.name) · \(entry.info.temp)")
            }
        case .accessoryRectangular:
            VStack(alignment: .leading, spacing: 1) {
                Text(entry.info.name.uppercased()).font(.system(size: 11, weight: .semibold, design: .monospaced))
                if entry.info.hasNext, let at = entry.info.nextAt {
                    Text(entry.info.nextTitle).font(.system(size: 14, weight: .semibold)).lineLimit(1)
                    Text(at, style: .time).font(.system(size: 12))
                } else {
                    Text("Nothing coming up").font(.system(size: 13, weight: .medium)).lineLimit(1)
                    if !entry.info.temp.isEmpty {
                        Text("\(entry.info.temp) \(entry.info.sky)").font(.system(size: 12)).lineLimit(1)
                    }
                }
            }
            .frame(maxWidth: .infinity, alignment: .leading)
        default:
            home
        }
    }

    private var home: some View {
        VStack(alignment: .leading, spacing: 5) {
            HStack(spacing: 6) {
                Circle()
                    .fill(entry.info.pcOnline ? Color.green : Color.orange)
                    .frame(width: 7, height: 7)
                Text(entry.info.name.uppercased())
                    .font(.system(size: 12, weight: .semibold, design: .monospaced))
                    .foregroundColor(accent)
                Spacer(minLength: 4)
                if !entry.info.temp.isEmpty {
                    Text(entry.info.temp)
                        .font(.system(size: 14, weight: .medium))
                        .foregroundColor(.white)
                }
            }
            Spacer(minLength: 0)
            if entry.info.hasNext, let at = entry.info.nextAt {
                Text(entry.info.nextTitle)
                    .font(.system(size: 15, weight: .semibold))
                    .foregroundColor(.white)
                    .lineLimit(2)
                Text(at, style: .time)
                    .font(.system(size: 12, weight: .medium, design: .monospaced))
                    .foregroundColor(accent)
            } else {
                Text("Nothing coming up")
                    .font(.system(size: 14, weight: .medium))
                    .foregroundColor(.white.opacity(0.85))
            }
            if family != .systemSmall {
                Text(entry.info.sky.isEmpty ? (entry.info.pcOnline ? "PC on" : "PC off") : "\(entry.info.sky) · \(entry.info.pcOnline ? "PC on" : "PC off")")
                    .font(.system(size: 12))
                    .foregroundColor(.white.opacity(0.65))
                    .lineLimit(1)
            }
            Text("Tap to talk")
                .font(.system(size: 11, weight: .medium))
                .foregroundColor(accent.opacity(0.75))
        }
        .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .topLeading)
    }
}

struct AtlasBackdrop: View {
    var body: some View {
        ZStack {
            Color(red: 0.016, green: 0.04, blue: 0.063)
            RadialGradient(colors: [Color(red: 0.27, green: 0.88, blue: 1.0).opacity(0.22), Color.clear],
                           center: .topTrailing, startRadius: 4, endRadius: 170)
        }
    }
}

extension View {
    @ViewBuilder
    func atlasBackground(_ family: WidgetFamily) -> some View {
        let onHome = family == .systemSmall || family == .systemMedium
        if #available(iOS 17.0, *) {
            self.containerBackground(for: .widget) {
                if onHome {
                    AtlasBackdrop()
                } else {
                    Color.clear
                }
            }
        } else {
            if onHome {
                self.padding(14).background(AtlasBackdrop())
            } else {
                self
            }
        }
    }
}

struct AtlasWidget: Widget {
    var body: some WidgetConfiguration {
        StaticConfiguration(kind: "ATLASWidget", provider: AtlasProvider()) { entry in
            AtlasWidgetView(entry: entry)
        }
        .configurationDisplayName("ATLAS")
        .description("What's next, the weather, and one tap to talk.")
        .supportedFamilies([.systemSmall, .systemMedium, .accessoryRectangular, .accessoryInline])
    }
}

@main
struct AtlasWidgets: WidgetBundle {
    var body: some Widget {
        AtlasWidget()
        #if canImport(ActivityKit) && !NO_LIVE
        if #available(iOS 16.2, *) {
            TimerLiveActivity()
        }
        #endif
    }
}
