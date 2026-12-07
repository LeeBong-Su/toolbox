# server (예정)

브라우저만으로는 어려운 변환을 처리할 서버 자리입니다. 아직 코드는 없어요.

## 구성 계획

```
server/
├── compose.yaml        # gotenberg + api
├── api/                # 얇은 API 게이트웨이 (업로드 크기 제한, 요청 수 제한, 파일 자동 삭제)
└── README.md
```

- **Gotenberg** (`gotenberg/gotenberg:8`): LibreOffice로 Office → PDF, Chromium으로 HTML → PDF를 처리해요. 컨테이너 하나로 바로 띄울 수 있어요.
- **API 게이트웨이**: Gotenberg를 바로 노출하지 않고 앞에 둬요. 파일 크기 제한(예: 20MB), IP별 요청 수 제한, 처리 후 즉시 삭제를 맡아요.
- **Ghostscript**: PDF 압축용. API 컨테이너 안에 같이 넣어요.

## 프런트엔드 연결

- `registry.ts`의 `needsServer: true` 도구는 서버 URL(`PUBLIC_API_URL` 환경변수)이 있을 때만 `ready`로 바꿔요.
- 서버를 쓰는 도구 페이지에는 '파일이 서버로 전송되고 처리 후 바로 삭제된다'는 안내를 따로 보여 줘야 해요. 지금의 '브라우저에서만 처리' 안내와 구분해야 합니다.
