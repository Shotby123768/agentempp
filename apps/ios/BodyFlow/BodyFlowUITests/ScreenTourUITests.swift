import XCTest

/// Passeio visual pelo app no modo demonstração (dados de exemplo, sem servidor).
/// Não verifica comportamento: só abre cada tela e guarda um print.
/// Os prints saem como anexos do resultado do teste (xcresult).
@MainActor
final class ScreenTourUITests: XCTestCase {
    private var counter = 0

    // MARK: - Entrada

    func test01_Entrada() {
        let auth = launch(["--ui-testing-fresh-auth"])
        pause(3); shot("entrada-login", auth); scrollShots("entrada-login", auth, times: 1)
        auth.terminate()

        let onboarding = launch(["--ui-testing-onboarding-welcome"])
        pause(3); shot("onboarding-boas-vindas", onboarding)
        for step in 1...6 {
            guard tapFirst(["Continuar", "Começar", "Próximo", "Avançar"], onboarding) else { break }
            pause(1.5); shot("onboarding-passo-\(step)", onboarding)
        }
        onboarding.terminate()

        let paywall = launch(["--ui-testing-prompt14-subscription-required"])
        pause(3); shot("assinatura-necessaria", paywall); scrollShots("assinatura-necessaria", paywall, times: 1)
        paywall.terminate()
    }

    // MARK: - Navegação clássica (5 abas)

    func test02_NavegacaoClassica() {
        let app = launch(["--ui-testing-prompt14-loaded"])
        guard tabBar(app).waitForExistence(timeout: 20) else { shot("classica-sem-abas", app); return }
        let tabs = [("tab.hoje", "classica-hoje"), ("tab.plano", "classica-plano"),
                    ("tab.registrar", "classica-registrar"), ("tab.progresso", "classica-progresso"),
                    ("tab.perfil", "classica-perfil")]
        for (id, name) in tabs {
            tabBar(app).buttons[id].tap(); pause(2)
            shot(name, app); scrollShots(name, app, times: 3)
        }

        // Telas internas
        tabBar(app).buttons["tab.registrar"].tap(); pause(1)
        for id in ["register.refeicao", "register.peso", "register.hidratacao", "register.treino"] {
            if tapID(id, app) { pause(2); shot("registrar-\(id.replacingOccurrences(of: "register.", with: ""))", app); dismiss(app) }
        }

        tabBar(app).buttons["tab.hoje"].tap(); pause(1)
        for id in ["today.flow-chat", "today.library", "today.history", "today.block.explanation"] {
            if tapID(id, app) { pause(2); shot("hoje-\(id.replacingOccurrences(of: "today.", with: ""))", app); scrollShots("hoje-\(id)", app, times: 1); dismiss(app) }
        }

        tabBar(app).buttons["tab.progresso"].tap(); pause(1)
        if tapID("progress.block.detail", app) { pause(2); shot("progresso-bloco-7700", app); scrollShots("progresso-bloco", app, times: 1); dismiss(app) }

        tabBar(app).buttons["tab.plano"].tap(); pause(1)
        if tapID("plan.detail", app) { pause(2); shot("plano-detalhe", app); scrollShots("plano-detalhe", app, times: 2); dismiss(app) }

        tabBar(app).buttons["tab.perfil"].tap(); pause(1)
        for id in ["profile.current-objective", "profile.coach-persona", "profile.reminders", "profile.billing", "profile.detail"] {
            if tapID(id, app) { pause(2); shot("perfil-\(id.replacingOccurrences(of: "profile.", with: ""))", app); scrollShots("perfil-\(id)", app, times: 1); dismiss(app) }
        }
        app.terminate()
    }

    // MARK: - Tutorial guiado

    func test03_Tutorial() {
        let app = launch(["--ui-testing-prompt14-loaded"])
        guard tabBar(app).waitForExistence(timeout: 20) else { return }
        tabBar(app).buttons["tab.perfil"].tap(); pause(1)
        if tapID("profile.tutorial", app) {
            pause(2); shot("tutorial-1", app)
            for step in 2...8 {
                guard tapFirst(["Próximo", "Continuar", "Avançar", "Entendi"], app) else { break }
                pause(1.5); shot("tutorial-\(step)", app)
            }
        }
        app.terminate()
    }

    // MARK: - Navegação nova (4 abas, conversa)

    func test04_NavegacaoConversa() {
        let app = launch(["--ui-testing-prompt14-loaded", "--ui-testing-conversational-navigation"])
        guard tabBar(app).waitForExistence(timeout: 20) else { shot("conversa-sem-abas", app); return }
        let tabs = [("tab.hoje", "conversa-flow"), ("tab.plano", "conversa-alimentacao"),
                    ("tab.registrar", "conversa-treino"), ("tab.progresso", "conversa-jornada")]
        for (id, name) in tabs {
            tabBar(app).buttons[id].tap(); pause(2)
            shot(name, app); scrollShots(name, app, times: 2)
        }
        if tapID("navigation.secondary-menu", app) {
            pause(1); shot("conversa-menu-mais", app)
            app.tap() // fecha o menu
        }
        app.terminate()
    }

    // MARK: - Estados especiais

    func test05_Estados() {
        let scenarios: [(String, String)] = [
            ("--ui-testing-prompt14-empty", "estado-vazio"),
            ("--ui-testing-prompt14-offline", "estado-offline"),
            ("--ui-testing-prompt14-mascot-variants", "mascote-variantes"),
            ("--ui-testing-prompt14-progress-official-weight", "progresso-peso-oficial"),
        ]
        for (arg, name) in scenarios {
            let app = launch([arg])
            pause(4); shot(name, app)
            if arg.contains("progress"), tabBar(app).exists {
                tabBar(app).buttons["tab.progresso"].tap(); pause(2); shot(name + "-aba", app)
            }
            app.terminate()
        }
        let dark = launch(["--ui-testing-prompt14-loaded"], dark: true)
        if tabBar(dark).waitForExistence(timeout: 20) {
            for (id, name) in [("tab.hoje", "escuro-hoje"), ("tab.progresso", "escuro-progresso")] {
                tabBar(dark).buttons[id].tap(); pause(2); shot(name, dark)
            }
        }
        dark.terminate()
    }

    // MARK: - Ajudantes

    private func launch(_ args: [String], dark: Bool = false) -> XCUIApplication {
        continueAfterFailure = true
        let app = XCUIApplication()
        app.launchArguments = ["--ui-testing"] + args + ["-AppleLanguages", "(pt-BR)", "-AppleLocale", "pt_BR"]
        if dark { app.launchArguments += ["-AppleInterfaceStyle", "Dark", "--ui-testing-dark"] }
        app.launch()
        return app
    }

    private func tabBar(_ app: XCUIApplication) -> XCUIElement {
        app.descendants(matching: .any)["navigation.tab-bar"].firstMatch
    }

    private func shot(_ name: String, _ app: XCUIApplication) {
        counter += 1
        let attachment = XCTAttachment(screenshot: app.screenshot())
        attachment.name = String(format: "%@-%02d-%@", String(describing: type(of: self)), counter, name)
        attachment.lifetime = .keepAlways
        add(attachment)
    }

    private func scrollShots(_ name: String, _ app: XCUIApplication, times: Int) {
        guard times > 0 else { return }
        for i in 1...times {
            app.swipeUp(velocity: .slow); pause(1)
            shot("\(name)-rolagem-\(i)", app)
        }
        for _ in 1...times { app.swipeDown(velocity: .fast) }
        pause(0.5)
    }

    @discardableResult
    private func tapID(_ id: String, _ app: XCUIApplication) -> Bool {
        let element = app.descendants(matching: .any)[id].firstMatch
        guard element.waitForExistence(timeout: 3) else { return false }
        if !element.isHittable { app.swipeUp(velocity: .slow) }
        guard element.isHittable else { return false }
        element.tap()
        return true
    }

    private func tapFirst(_ labels: [String], _ app: XCUIApplication) -> Bool {
        for label in labels {
            let button = app.buttons[label].firstMatch
            if button.exists, button.isHittable { button.tap(); return true }
        }
        return false
    }

    private func dismiss(_ app: XCUIApplication) {
        let back = app.navigationBars.buttons.allElementsBoundByIndex
            .filter { $0.isHittable }
            .min(by: { $0.frame.minX < $1.frame.minX })
        if let back, back.frame.minX < 80 { back.tap(); pause(1); return }
        for label in ["Fechar", "Cancelar", "OK", "Concluir"] where app.buttons[label].firstMatch.isHittable {
            app.buttons[label].firstMatch.tap(); pause(1); return
        }
        app.swipeDown(velocity: .fast); pause(1)
    }

    private func pause(_ seconds: TimeInterval) {
        RunLoop.current.run(until: Date().addingTimeInterval(seconds))
    }
}
