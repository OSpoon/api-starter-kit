# iOS 实机测试签名

本指南说明如何用 Apple Personal Team 在注册的 iPhone 上做短期开发测试，并让 Codemagic 构建 development IPA。Xcode 所在的 Mac 用于生成和导出签名文件；Codemagic 负责最终 CI 构建，本机 Xcode 生成的 App 包不作为交付产物。

## 两个移动端的签名标识

| 应用                 | Bundle ID               |
| -------------------- | ----------------------- |
| Authenticator Mobile | `com.osp.authenticator` |
| AI Assistant Mobile  | `com.osp.assistant`     |

每个 Bundle ID 都需要自己的 development provisioning profile。两个 profile 可以使用同一张 Apple Development 证书，但该证书必须分别包含在两个 profile 中。

## 用 Xcode 刷新 profile

在登录了 Apple Account 的 Mac 上，对每个 App 项目分别操作：

1. 打开 `ios/App/App.xcodeproj`，选中 `App` target 的 **Signing & Capabilities**。
2. 开启 **Automatically manage signing**，Team 选择对应的 **Personal Team**，确认 Bundle ID 与上表一致。
3. 连接要安装应用的 iPhone，在 Xcode 中选择该设备并运行 App。两个应用都需要各运行一次；此步骤用于刷新 Xcode 管理的签名文件，Codemagic 仍负责最终构建。

如果 Xcode 提示设备需要解锁以启用开发服务，解锁 iPhone 后点 **Retry**。首次运行开发签名 App 时若系统要求开启 Developer Mode，在 iPhone 的 **设置 → 隐私与安全性 → 开发者模式**开启并重启；重启后再次确认并输入锁屏密码。

Personal Team 最多注册 10 个 App ID 和 3 台测试设备，每台设备最多安装 3 个 App；App ID、设备登记和设备安装 profile 均在 7 天后到期。profile 到期后需重新 provision、构建并安装。Personal Team 只用于个人设备短期开发测试，不支持 TestFlight 或 App Store 发布。详见 [Apple Developer 账户说明](https://developer.apple.com/help/account/basics/about-your-developer-account/)。

## 找到并核对 profile

下面的命令会查找近期构建嵌入 App 包的所有 profile，并逐个输出 App ID 和到期时间：

```sh
find "$HOME/Library/Developer/Xcode/DerivedData" -mmin -60 \
  -path '*/Build/Products/Debug-iphoneos/App.app/embedded.mobileprovision' -print |
while IFS= read -r profile; do
  plist="$(mktemp)"
  if ! security cms -D -i "$profile" > "$plist"; then
    rm -f "$plist"
    continue
  fi

  printf '\nProfile: %s\n' "$profile"
  printf 'App ID: '
  /usr/libexec/PlistBuddy -c 'Print :Entitlements:application-identifier' "$plist"
  printf 'Expires: '
  /usr/libexec/PlistBuddy -c 'Print :ExpirationDate' "$plist"
  rm -f "$plist"
done
```

`application-identifier` 应分别以 `com.osp.authenticator` 或 `com.osp.assistant` 结尾。不要通过 DerivedData 路径顺序猜测 profile 属于哪个 App。若命令没有输出，先在 Xcode 连接 iPhone 并运行两个 App，再重试。

根据 App ID 选择对应的输出路径，可复制成便于上传的文件名。例如：

```sh
cp "/path/to/embedded.mobileprovision" "$HOME/Downloads/authenticator.mobileprovision"
```

Assistant profile 同样复制为 `assistant.mobileprovision`。

## 导出并上传 Apple Development 证书

Codemagic 必须持有 profile 中对应的证书及其私钥。先在 Mac 终端查看代码签名身份：

```sh
security find-identity -v -p codesigning "$HOME/Library/Keychains/login.keychain-db"
```

如果有同名证书，按指纹选择有效、未吊销且与 profile 匹配的身份。用 **钥匙串访问 → 登录 → 我的证书**选中对应证书，确认其下有私钥，再通过 **文件 → 导出项目**导出为 `.p12` 并设置导出密码。不要用 `security export -t identities` 批量导出多个身份。更多步骤见 [Apple 钥匙串导入与导出说明](https://support.apple.com/guide/keychain-access/import-and-export-keychain-items-on-mac/kyca35961/mac)。

在 Codemagic 的 **Settings → codemagic.yaml settings → Code signing identities** 中：

1. 在 **iOS certificates** 上传 `.p12` 并输入导出密码。
2. 在 **iOS provisioning profiles** 分别上传两个 `.mobileprovision`，为每个上传项使用唯一的 Reference name。profile 必须包含目标 iPhone 的 UDID。
3. 检查每条 profile 的 Team、Bundle ID、类型和到期日；Certificate 状态应显示匹配成功。

若 Certificate 显示 **Not uploaded**，表示 Codemagic 没有与该 profile 匹配的证书；核对 `.p12` 是否对应有效 identity，以及该证书是否包含在 profile 中。`.p12` 包含私钥，不要提交到仓库或分享给 Codemagic 以外的对象，也不要把导出密码放进 YAML。

## Codemagic 构建与安装

每个 iOS workflow 的 `ios_signing` 都应使用 `distribution_type: development`，并配置与 App 一致的 `bundle_identifier`。在 `xcode-project build-ipa` 之前运行 `xcode-project use-profiles`；Codemagic 会按签名类型和 Bundle ID 匹配上传的文件。详情见 [Codemagic iOS 签名指南](https://docs.codemagic.io/yaml-code-signing/signing-ios/)。

签名文件更新后，运行对应的 Codemagic workflow 构建 IPA。要安装到真机，可连接已登记的 iPhone，使用 Apple Configurator 2 选择设备，点击 **Add (+) → Apps → Choose from my Mac** 并选择 Codemagic 下载的 IPA；这一步只安装 Codemagic 生成的 IPA，不会在本机重新构建。参见 [Apple Configurator 2 安装说明](https://help.apple.com/xcode/mac/current/en.lproj/devade83d1d7.html)。

profile 页面显示匹配并不代表 IPA 已成功构建或安装。Personal Team profile 7 天后过期，需重新在 Xcode 连接设备并运行两个 App，上传各自的新 profile，再由 Codemagic 重建并重新安装。
