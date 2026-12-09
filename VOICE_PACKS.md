# Winter Atelier 角色語音包

本專案參考 [Ark-Voice](https://github.com/isHarryh/Ark-Voice) 的每角色整合音檔與片段時間索引方式。未收錄或分發《明日方舟》配音。請使用自行錄製或已取得適當授權的音訊。

## 格式

將同一位角色的錄音依序合併成單聲道 MP3、WAV、M4A 或瀏覽器支援的 OGG 檔。建議 iPhone 使用 MP3 或 WAV。索引時間單位為秒，end 為不包含的結束點，或由下一片段 start 推算。

```json
{
  "version": 1,
  "characters": {
    "fairy": {
      "file": "voices/lumi.mp3",
      "duration": 12.8,
      "credit": "配音者或授權來源",
      "clips": [
        {"id":"talk_1","text":"你的願望，我已經聽見了。","start":0,"end":3.8},
        {"id":"talk_2","text":"今晚的星星，想陪你一起閃閃發亮。","start":3.8,"end":8.2},
        {"id":"talk_3","text":"要不要和我的小星星一起散步呢？","start":8.2,"end":12.8}
      ]
    }
  }
}
```

每個片段都必須設定 `text`，填入音檔的完整逐字稿，並錄製相符的內容。程式只會在 `text` 與顯示台詞完全一致時播放該錄音；缺少 `text` 的舊索引會略過，只有 `talk_1` 等編號不足以配對。上例時間僅為格式示意，請依實際錄音設定起訖時間。

未配對的台詞、角色即時互動與錄音載入失敗時，使用系統語音朗讀同一句文字。字幕在載入與播放期間持續顯示，播放結束後短暫保留；切換角色、停止或重來時同步清除。遊戲不再將不相關的原音片段配上小鎮故事字幕。

正式部署：把音訊上傳到 voices/，更新根目錄 voice_packs.json。個人試聽：打開手札 → 角色語音庫 → 匯入語音包，同時選取 JSON 與音檔。個人匯入只在當前頁面有效，不會上傳至伺服器。未提供錄音的台詞使用系統中文 TTS。

## 角色 ID

居民 house_01 至 house_10；訪客 yeti, elf, deer, fox, fairy, snowman, santa, baker, penguin, rabbit, caroler, bear。

## 參考與權利

Ark-Voice README 說明其語音素材版權屬上海鷹角網絡有限公司。本專案只參考資料組織方式，不包含其音訊，也不主張其素材可自由再利用。
