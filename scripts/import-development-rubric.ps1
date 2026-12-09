param([string]$Source, [string]$Output)
$ErrorActionPreference='Stop'
$excel=New-Object -ComObject Excel.Application
$excel.Visible=$false; $excel.DisplayAlerts=$false
try {
 $book=$excel.Workbooks.Open((Resolve-Path -LiteralPath $Source).Path,0,$true)
 $items=@(); $excluded=@(); $hash=(Get-FileHash -LiteralPath $Source -Algorithm SHA256).Hash.ToLower()
 foreach($sheet in $book.Worksheets){
  $name=$sheet.Name
  if($name -match '补充|备选|增补|新补|目标X|^19[d-e]' -or $name -in @('目标16a-E','目标19a-E')){$excluded+=@{sheet=$name;reason='备选或存在中文主版本'};continue}
  $match=[regex]::Match($name,'(?:目标\s*)?(\d+)\s*([a-z])?')
  if(!$match.Success){$excluded+=@{sheet=$name;reason='无法确定指标ID'};continue}
  $objective=[int]$match.Groups[1].Value; $id=$match.Groups[1].Value+$match.Groups[2].Value
  if($items.id -contains $id){$excluded+=@{sheet=$name;reason='重复指标ID'};continue}
  $header=0; $start=0; $cols=@{}; $anchors=@(); $bands=@(); $warnings=@()
  for($r=1;$r -le 8;$r++){for($c=1;$c -le 20;$c++){if($sheet.Cells.Item($r,$c).Text -match '^(?i)\s*not\s*yet\s*$'){$header=$r;$start=$c;break}};if($header){break}}
  if(!$header){$excluded+=@{sheet=$name;reason='无级别标尺'};continue}
  for($c=$start;$c -le 24;$c++){$t=$sheet.Cells.Item($header,$c).Text.Trim();if($c -eq $start){$cols[$c]=0}elseif($t -match '^\d+$'){$cols[$c]=[int]$t}}
  foreach($c in @($cols.Keys | Sort-Object)){ $cell=$sheet.Cells.Item(($header+1),$c); $text=$cell.Text.Trim(); if($text){$anchors+=@{level=$cols[$c];description=$text;cell=$cell.Address($false,$false)}} }
  for($r=$header+2;$r -le [Math]::Min($header+10,$sheet.UsedRange.Rows.Count);$r++){
   $age='';$levels=@();for($c=1;$c -le 24;$c++){$cell=$sheet.Cells.Item($r,$c);if($cell.Text.Trim() -match '^\d\s*-\s*\d$'){$age=$cell.Text.Trim() -replace '\s',''};if($cols.ContainsKey($c) -and $cell.Interior.Pattern -ne -4142 -and $cell.Interior.Color -notin @(0,16777215)){$levels+= $cols[$c]}}
   if($age -and $levels.Count){$parts=$age.Split('-');$bands+=@{minMonths=([int]$parts[0]*12);maxMonths=([int]$parts[1]*12);low=($levels|Measure-Object -Minimum).Minimum;high=($levels|Measure-Object -Maximum).Maximum;row=$r;label=$age}}
  }
  $labels=@();for($r=1;$r -lt $header;$r++){for($c=1;$c -le 5;$c++){$t=$sheet.Cells.Item($r,$c).Text.Trim();if($t){$labels+=$t}}}
  $dimension=if($labels.Count){$labels[-1]}else{$id}
  $title=($labels | Where-Object {$_ -match ("(?:Objective\s*|目标\s*)"+$objective+'(?:\D|$)')} | Select-Object -First 1)
  if(!$title){$warnings+='目标标题待核对';$title="目标$objective"}
  $items+=@{id=$id;objectiveId=[string]$objective;name=$dimension;objectiveName=$title;maxLevel=($cols.Values|Measure-Object -Maximum).Maximum;anchors=$anchors;ageBands=$bands;sourceSheet=$name;scoreHeaderRow=$header;status=if($anchors.Count -and $bands.Count){'active'}else{'unconfigured'};warnings=$warnings}
 }
 $result=@{schema='edu-manager.development-rubric.v1';version='xls-20261209-v1';source=@{filename=[IO.Path]::GetFileName($Source);sha256=$hash};dimensions=$items;excluded=$excluded;objectiveExpectations=@{'7'=@(@{minMonths=0;maxMonths=12;low=1;high=3},@{minMonths=12;maxMonths=24;low=4;high=7},@{minMonths=24;maxMonths=36;low=6;high=10},@{minMonths=36;maxMonths=48;low=8;high=13},@{minMonths=48;maxMonths=60;low=11;high=15},@{minMonths=60;maxMonths=72;low=14;high=16})};objectiveExpectationSource='学龄前儿童全域量化测评体系简介_V2.pdf 第17页；目标7以PDF明确范围为准，不能与XLS版本混算'}
 $result | ConvertTo-Json -Depth 20 | Set-Content -LiteralPath $Output -Encoding utf8
 Write-Output ("dimensions="+$items.Count+" excluded="+$excluded.Count)
 $book.Close($false)
} finally {$excel.Quit();[void][Runtime.InteropServices.Marshal]::ReleaseComObject($excel)}
