# FLAT Condomínios - envia os SMS da app de Manutenção pelo aparelho Yeastar TG200.
# Corre em segundo plano no PC do escritório (tarefa "FLAT SMS"), instalado por instalar.ps1.
# De minuto a minuto pergunta à app se há SMS por enviar e entrega-os ao aparelho. Não abre portas nem recebe ligações de fora.
# Só envia: nunca lê, guarda, apaga, reencaminha nem regista SMS recebidos. Só se liga ao aparelho enquanto há um SMS para enviar.
param([string]$Pasta = "$env:ProgramData\FlatSMS", [switch]$UmaVez, [switch]$Verificar)
$ErrorActionPreference = 'Stop'
[Net.ServicePointManager]::SecurityProtocol = [Net.ServicePointManager]::SecurityProtocol -bor [Net.SecurityProtocolType]::Tls12

function Registar([string]$t) {
  $f = Join-Path $Pasta 'registo.txt'
  try {
    if ((Test-Path $f) -and (Get-Item $f).Length -gt 1MB) { Move-Item $f (Join-Path $Pasta 'registo-anterior.txt') -Force }
    Add-Content -Path $f -Value ((Get-Date -Format 'yyyy-MM-dd HH:mm:ss') + '  ' + $t) -Encoding UTF8
  } catch { }
}

# palavra-passe e chave ficam cifradas pelo Windows: só servem neste computador (e, na instalação sem administrador, só para este utilizador)
function Abrir([string]$v) {
  Add-Type -AssemblyName System.Security
  $ambito = $(if ($cfg.ambito -eq 'utilizador') { [Security.Cryptography.DataProtectionScope]::CurrentUser } else { [Security.Cryptography.DataProtectionScope]::LocalMachine })
  $b = [Security.Cryptography.ProtectedData]::Unprotect([Convert]::FromBase64String($v), $null, $ambito)
  return [Text.Encoding]::UTF8.GetString($b)
}

function Pedir([string]$funcao, $dados) {
  $corpo = [Text.Encoding]::UTF8.GetBytes(($dados | ConvertTo-Json -Compress))
  return Invoke-RestMethod -Method Post -Uri "$($cfg.url)/rest/v1/rpc/$funcao" -Headers @{ apikey = $cfg.anon } -ContentType 'application/json; charset=utf-8' -Body $corpo -TimeoutSec 30
}

# ---------- aparelho ----------
function Ler($lig, [string]$padrao, [int]$segundos) {   # lê até aparecer o padrão; devolve o texto lido, ou $null se o tempo acabar
  $fim = (Get-Date).AddSeconds($segundos); $buf = New-Object byte[] 4096
  while ($true) {
    if ($lig.lido -match $padrao) { return $lig.lido }
    if ((Get-Date) -ge $fim) { return $null }
    if ($lig.fluxo.DataAvailable) {
      $n = $lig.fluxo.Read($buf, 0, $buf.Length)
      if ($n -le 0) { return $null }
      $lig.lido += [Text.Encoding]::ASCII.GetString($buf, 0, $n)
      # SÓ ENVIA: um SMS recebido (ex.: código do banco) que passe na ligação é deitado fora aqui, sem ser lido nem guardado
      $lig.lido = [regex]::Replace($lig.lido, '(?s)Event:\s*ReceivedSMS.*?(--END SMS EVENT--|\r\n\r\n)', '')
      [Array]::Clear($buf, 0, $n)
    } else { Start-Sleep -Milliseconds 100 }
  }
}
function Escrever($lig, [string]$t) { $b = [Text.Encoding]::ASCII.GetBytes($t); $lig.fluxo.Write($b, 0, $b.Length); $lig.fluxo.Flush() }

function Ligar {
  $c = New-Object Net.Sockets.TcpClient
  try {
    $espera = $c.BeginConnect($cfg.ip, [int]$cfg.portaTcp, $null, $null)
    if (-not $espera.AsyncWaitHandle.WaitOne(8000)) { throw 'o aparelho não responde' }
    try { $c.EndConnect($espera) } catch { throw 'não consegui ligar ao aparelho (desligado ou endereço errado)' }
    $lig = @{ tcp = $c; fluxo = $c.GetStream(); lido = '' }
    Escrever $lig ("Action: Login`r`nUsername: $(Abrir $cfg.utilizador)`r`nSecret: $(Abrir $cfg.senha)`r`n`r`n")
    $r = Ler $lig 'Response:\s*(Success|Error)' 10
    if (-not $r) { throw 'o aparelho não respondeu à entrada' }
    if ($r -match 'Response:\s*Error') {
      [void](Ler $lig 'Message:[^\r\n]*\r?\n' 2)   # a explicação vem na linha seguinte
      $script:resposta = [regex]::Match($lig.lido, 'Message:\s*([^\r\n]{0,80})').Groups[1].Value.Trim()
      throw 'o aparelho recusou o utilizador ou a palavra-passe da API'
    }
    return $lig
  } catch { $c.Close(); throw }
}

# devolve @(estado, erro). 'devolver' = de certeza que não saiu, pode tentar outra vez.
function Enviar($sms) {
  $num = [string]$sms.numero; $txt = [string]$sms.texto
  if ($num -notmatch '^9[1236]\d{7}$') { return @('falhou', 'número inválido') }
  if ($txt.Length -gt 160 -or $txt -notmatch '^[A-Za-z0-9 .,:;/()-]+$') { return @('falhou', 'texto inválido') }
  try { $lig = Ligar } catch { return @('devolver', $_.Exception.Message) }
  try {
    $lig.lido = ''; $ref = 900000 + [long]$sms.id   # referência própria, para não se confundir com as da MySMS
    try { Escrever $lig ("Action: smscommand`r`ncommand: gsm send sms $([int]$cfg.sim + 1) $num `"$txt`" $ref`r`n`r`n") }
    catch { return @('falhou', 'a ligação ao aparelho caiu a meio (pode ter sido enviado)') }
    $r = Ler $lig "(?s)Response:\s*Error|Event:\s*UpdateSMSSend(?:(?!--END).)*?\bID:\s*$ref\b(?:(?!--END).)*?Status:\s*\d" 60
    if (-not $r) { return @('falhou', 'o aparelho não confirmou (pode ter sido enviado)') }
    if ($r -match 'Response:\s*Error') { return @('falhou', 'o aparelho recusou o SMS') }
    $m = [regex]::Match($r, "(?s)Event:\s*UpdateSMSSend(?:(?!--END).)*?\bID:\s*$ref\b(?:(?!--END).)*?Status:\s*(\d)")
    if ($m.Groups[1].Value -eq '1') { return @('enviado', '') }
    return @('falhou', 'a rede móvel não aceitou o SMS (ver SIM e saldo)')
  } catch { return @('falhou', 'erro a falar com o aparelho (pode ter sido enviado)') }
  finally { $lig.tcp.Close() }
}

function Tratar {   # trata todos os SMS que estão à espera, um de cada vez
  while ($true) {
    $lista = Pedir 'sms_buscar' @{ p_chave = (Abrir $cfg.chave) }   # em variável: o PowerShell 5.1 só assim separa a lista
    $sms = $lista | Where-Object { $_ -and $_.id } | Select-Object -First 1
    if (-not $sms) { return }
    $r = Enviar $sms
    Registar "SMS $($sms.id): $($r[0]) $($r[1])"
    for ($i = 1; ; $i++) {   # o resultado tem de chegar à app
      try { [void](Pedir 'sms_resultado' @{ p_chave = (Abrir $cfg.chave); p_id = $sms.id; p_estado = $r[0]; p_erro = $r[1] }); break }
      catch { if ($i -ge 20) { Registar "SMS $($sms.id): não consegui avisar a app: $($_.Exception.Message)"; break }; Start-Sleep -Seconds $(if ($UmaVez) { 1 } else { 30 }) }
    }
    if ($r[0] -eq 'devolver') { return }
    Start-Sleep -Seconds $(if ($UmaVez) { 1 } else { 12 })   # o aparelho aceita 1 SMS a cada 10 segundos
  }
}

$cfg = Get-Content (Join-Path $Pasta 'config.json') -Raw -Encoding UTF8 | ConvertFrom-Json
if ($Verificar) {   # usado pelo instalador: responde numa só linha, sem acentos nem erros do PowerShell
  try { $l = Ligar; $l.tcp.Close(); return 'ok' }
  catch { $m = $_.Exception.Message; if ($m -match 'ligar ao aparelho|não responde$') { return 'erro-ligacao' }; if ($m -match 'recusou') { return "erro-entrada $script:resposta" }; return 'erro-outro' }
}
if ($UmaVez) { Tratar; return }
# só um programa a correr neste computador, mesmo com duas instalações
$unico = $null
try { $novo = $false; $unico = New-Object Threading.Mutex($true, 'Global\FlatSMS', [ref]$novo); if (-not $novo) { return } } catch { return }
Registar 'Programa iniciado.'
$ultimo = ''
while ($true) {
  try { Tratar; $ultimo = '' }
  catch { $m = $_.Exception.Message; if ($m -ne $ultimo) { Registar "Sem ligação à app: $m"; $ultimo = $m } }
  Start-Sleep -Seconds 60
}
