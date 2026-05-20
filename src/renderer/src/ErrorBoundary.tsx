import { Component, ErrorInfo, ReactNode } from 'react'

type Props = {
  children: ReactNode
}

type State = {
  hasError: boolean
  message: string
}

export default class ErrorBoundary extends Component<Props, State> {
  state: State = {
    hasError: false,
    message: ''
  }

  static getDerivedStateFromError(error: Error): State {
    return {
      hasError: true,
      message: error.message
    }
  }

  componentDidCatch(error: Error, errorInfo: ErrorInfo): void {
    console.error('Renderer crashed', error, errorInfo)
  }

  private resetApp = (): void => {
    localStorage.clear()
    window.location.reload()
  }

  render(): ReactNode {
    if (!this.state.hasError) return this.props.children

    return (
      <main className="fallback-screen">
        <section>
          <p className="eyebrow">Tomato Focus</p>
          <h1>界面数据异常</h1>
          <p>本地状态已损坏或版本升级后不兼容。可以清理本地状态后重新进入，不会影响应用安装。</p>
          <code>{this.state.message}</code>
          <button type="button" onClick={this.resetApp}>
            清理并重启
          </button>
        </section>
      </main>
    )
  }
}
