# 震翔跆拳道舘 對打計分

訓練用的跆拳道對打計分網頁：主控台、大螢幕、裁判按分、比賽紀錄。用瀏覽器開啟即可，不需登入。

- `index.html`：網站本體，由 `python3 src/build.py` 產生，請改 `src/` 裡的檔案再重新產生。
- `src/rules.js`：計分規則，測試用 `node --test src/rules.test.js`。
- `src/net.js`：房間連線，以 PeerJS 公用伺服器配對後，裝置之間以 WebRTC 傳輸。
- 比賽紀錄只存在主控台裝置的瀏覽器，不會上傳到這裡。

使用 [PeerJS](https://github.com/peers/peerjs) 與 [qrcode-generator](https://github.com/kazuhikoarase/qrcode-generator)，皆為 MIT 授權。
