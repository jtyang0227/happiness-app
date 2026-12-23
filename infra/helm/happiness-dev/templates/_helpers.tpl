{{- define "dev.guard" -}}
{{- if ne .Release.Namespace "happiness-dev" }}{{ fail "이 차트는 happiness-dev 네임스페이스에만 설치한다" }}{{ end -}}
{{- end -}}

{{- /* 권한을 모두 뺀 컨테이너 */ -}}
{{- define "dev.locked" -}}
allowPrivilegeEscalation: false
readOnlyRootFilesystem: true
capabilities: { drop: [ALL] }
{{- end -}}
