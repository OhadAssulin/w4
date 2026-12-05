// Notifications on iPhone while W4 is running (in the foreground, or in the time
// iOS gives it in the background): a banner for a message in another
// conversation, Reply from the notification, the unread count on the app icon,
// and a tap opens the conversation. The same contract as the desktop's
// (window.w4.notify / setBadge / onNotificationClick / onNotificationReply).
// Notifications while W4 isn't running need Apple push (APNs) and a push
// gateway, which this doesn't do.
import Capacitor
import UIKit
import UserNotifications

@objc(NotifyPlugin)
public class NotifyPlugin: CAPPlugin, CAPBridgedPlugin, UNUserNotificationCenterDelegate {
    public let identifier = "NotifyPlugin"
    public let jsName = "W4Notify"
    public let pluginMethods: [CAPPluginMethod] = [
        CAPPluginMethod(name: "requestPermission", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "checkPermission", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "show", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "clear", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "setBadge", returnType: CAPPluginReturnPromise),
    ]

    private static let category = "w4.message"
    private static let replyAction = "w4.reply"

    override public func load() {
        let center = UNUserNotificationCenter.current()
        center.delegate = self
        let reply = UNTextInputNotificationAction(identifier: NotifyPlugin.replyAction, title: "Reply", options: [], textInputButtonTitle: "Send", textInputPlaceholder: "Message")
        center.setNotificationCategories([UNNotificationCategory(identifier: NotifyPlugin.category, actions: [reply], intentIdentifiers: [], options: [])])
    }

    @objc func requestPermission(_ call: CAPPluginCall) {
        UNUserNotificationCenter.current().requestAuthorization(options: [.alert, .sound, .badge]) { granted, _ in
            call.resolve(["granted": granted])
        }
    }

    /// Whether notifications are allowed, without asking (test builds never ask).
    @objc func checkPermission(_ call: CAPPluginCall) {
        UNUserNotificationCenter.current().getNotificationSettings { settings in
            call.resolve(["granted": settings.authorizationStatus == .authorized])
        }
    }

    @objc func show(_ call: CAPPluginCall) {
        guard let roomId = call.getString("roomId"), let title = call.getString("title") else { return call.reject("roomId and title are required") }
        let content = UNMutableNotificationContent()
        content.title = title
        if let subtitle = call.getString("subtitle") { content.subtitle = subtitle }
        content.body = call.getString("body") ?? ""
        content.threadIdentifier = roomId
        content.userInfo = ["roomId": roomId]
        if call.getBool("replyable") == true { content.categoryIdentifier = NotifyPlugin.category }
        if call.getBool("silent") != true { content.sound = .default }
        let request = UNNotificationRequest(identifier: "\(roomId)|\(UUID().uuidString)", content: content, trigger: nil)
        UNUserNotificationCenter.current().add(request) { error in
            if let error = error { call.reject(error.localizedDescription) } else { call.resolve() }
        }
    }

    /// Takes a conversation's notifications off the screen (it was opened).
    @objc func clear(_ call: CAPPluginCall) {
        guard let roomId = call.getString("roomId") else { return call.reject("roomId is required") }
        let center = UNUserNotificationCenter.current()
        center.getDeliveredNotifications { delivered in
            center.removeDeliveredNotifications(withIdentifiers: delivered.filter { $0.request.content.threadIdentifier == roomId }.map { $0.request.identifier })
            call.resolve()
        }
    }

    @objc func setBadge(_ call: CAPPluginCall) {
        let count = max(0, call.getInt("count") ?? 0)
        if #available(iOS 16.0, *) {
            UNUserNotificationCenter.current().setBadgeCount(count) { _ in call.resolve() }
        } else {
            DispatchQueue.main.async {
                UIApplication.shared.applicationIconBadgeNumber = count
                call.resolve()
            }
        }
    }

    /// Shown while W4 is open too (another conversation), like Messages does.
    public func userNotificationCenter(_ center: UNUserNotificationCenter, willPresent notification: UNNotification, withCompletionHandler completionHandler: @escaping (UNNotificationPresentationOptions) -> Void) {
        completionHandler([.banner, .list, .sound])
    }

    public func userNotificationCenter(_ center: UNUserNotificationCenter, didReceive response: UNNotificationResponse, withCompletionHandler completionHandler: @escaping () -> Void) {
        defer { completionHandler() }
        guard let roomId = response.notification.request.content.userInfo["roomId"] as? String else { return }
        if let text = (response as? UNTextInputNotificationResponse)?.userText, !text.isEmpty {
            notifyListeners("reply", data: ["roomId": roomId, "text": text], retainUntilConsumed: true)
        } else if response.actionIdentifier == UNNotificationDefaultActionIdentifier {
            notifyListeners("open", data: ["roomId": roomId], retainUntilConsumed: true)
        }
    }
}
