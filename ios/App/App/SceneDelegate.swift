import UIKit
import Capacitor

// iOS 27 refuses to launch apps without the UIScene life cycle ("UIScene life cycle is required
// for app"). The window and the Capacitor web view come from Main.storyboard, named in Info.plist's
// UIApplicationSceneManifest; URL opens and universal links go through Capacitor's scene proxy so
// the App plugin still sees them.
class SceneDelegate: UIResponder, UIWindowSceneDelegate {

    var window: UIWindow?

    func scene(_ scene: UIScene, willConnectTo session: UISceneSession, options connectionOptions: UIScene.ConnectionOptions) {
        SceneDelegateProxy.shared.scene(scene, willConnectTo: session, options: connectionOptions)
    }

    func scene(_ scene: UIScene, openURLContexts URLContexts: Set<UIOpenURLContext>) {
        SceneDelegateProxy.shared.scene(scene, openURLContexts: URLContexts)
    }

    func scene(_ scene: UIScene, continue userActivity: NSUserActivity) {
        SceneDelegateProxy.shared.scene(scene, continue: userActivity)
    }
}
