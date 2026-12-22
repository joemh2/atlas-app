import SwiftUI
import WidgetKit
#if canImport(ActivityKit) && !NO_LIVE
import ActivityKit

@available(iOS 16.2, *)
struct TimerLiveActivity: Widget {
    private let red = Color(red: 1.0, green: 0.23, blue: 0.19)

    var body: some WidgetConfiguration {
        ActivityConfiguration(for: TimerActivityAttributes.self) { context in
            HStack(spacing: 12) {
                Image(systemName: "timer")
                    .font(.system(size: 22, weight: .medium))
                    .foregroundColor(red)
                Text(title(context.attributes.label))
                    .font(.system(size: 16, weight: .medium))
                    .foregroundColor(.white)
                    .lineLimit(1)
                Spacer(minLength: 8)
                count(context.state, done: context.isStale)
                    .font(.system(size: 32, weight: .light).monospacedDigit())
                    .foregroundColor(red)
                    .frame(maxWidth: 130, alignment: .trailing)
            }
            .padding(16)
            .activityBackgroundTint(Color.black)
            .activitySystemActionForegroundColor(red)
        } dynamicIsland: { context in
            DynamicIsland {
                DynamicIslandExpandedRegion(.leading) {
                    Text(title(context.attributes.label)).font(.system(size: 15, weight: .medium)).lineLimit(1)
                }
                DynamicIslandExpandedRegion(.trailing) {
                    count(context.state, done: context.isStale)
                        .font(.system(size: 24, weight: .light).monospacedDigit())
                        .foregroundColor(red)
                        .frame(maxWidth: 100, alignment: .trailing)
                }
            } compactLeading: {
                Image(systemName: "timer").foregroundColor(red)
            } compactTrailing: {
                count(context.state, done: context.isStale)
                    .font(.system(size: 13).monospacedDigit())
                    .foregroundColor(red)
                    .frame(maxWidth: 48)
            } minimal: {
                Image(systemName: "timer").foregroundColor(red)
            }
            .keylineTint(red)
        }
    }

    private func title(_ label: String) -> String {
        label.isEmpty ? "Timer" : label
    }

    @ViewBuilder
    private func count(_ state: TimerActivityAttributes.ContentState, done: Bool) -> some View {
        if done || state.end <= state.start {
            Text("Done")
        } else {
            Text(timerInterval: state.start...state.end, countsDown: true)
                .multilineTextAlignment(.trailing)
        }
    }
}
#endif
