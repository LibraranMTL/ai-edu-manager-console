const labels:Record<string,[string,string]>={
  pending:['指标待发布','Indicators pending'],partial:['部分指标已发布','Some indicators published'],
  published:['指标已发布','Indicators published'],none:['无可发布指标','No publishable indicators']
}
export function indicatorReceipt(status:string|undefined,en:boolean){
  return status&&labels[status]?' · '+labels[status][en?1:0]:''
}

const digestionLabels:Record<string,[string,string]>={pending:['待消化','Awaiting digestion'],partial:['部分消化','Partially digested'],completed:['消化完成','Digested'],indicator_unresolved:['已识别 · 指标待核验','Extracted · evidence pending'],unreadable:['原件待识别','Readability pending'],identity_conflict:['身份冲突','Identity conflict']};
export function digestionReceipt(status:string|undefined,en:boolean){return status&&digestionLabels[status]?' · '+digestionLabels[status][en?1:0]:''}

export function intakeMessage(message:string|undefined,en:boolean){
  if(!message)return '';
  if(/intake_scope_changed|上传目标已变化|学生已变化|代次已变化|health_scope_changed|student_changed/.test(message))
    return en?'Student, device or host version changed. Original retained locally.':'学生、设备或主机代次已变化，原件保留在本机。';
  if(/intake_unavailable|invalid_intake_probe|安全归档|health_requires_student_target|health_permission/.test(message))
    return en?'Secure intake unavailable. Check the student target and upload permission.':'安全归档不可用，请核对目标学生和上传权限。';
  if(/receipt_unknown|回执暂不能核对|上传响应回执/.test(message))
    return en?'Receipt unverified. Check intake status before retrying.':'回执尚未核实，重试前先核对收件状态。';
  return message;
}
