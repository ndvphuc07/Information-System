import type { Role } from '../types/api';

export type Language = 'vi' | 'en' | 'zh-CN';

export interface TranslationDict {
  langLabel: string;
  systemName: string;
  systemShort: string;
  scopeBadge: string;
  loginTitle: string;
  usernameLabel: string;
  usernamePlaceholder: string;
  passwordLabel: string;
  passwordPlaceholder: string;
  loginBtn: string;
  loginLoading: string;
  loginError: string;
  loginUnavailable: string;
  loginDisabled: string;
  navSettings: string;
  navLogout: string;
  pageTitle: string;
  loadingSettings: string;
  loadError: string;
  retryBtn: string;
  readonlyBadge: string;
  readonlyNotice: string;
  secRop: string;
  secD8: string;
  serviceLevelLabel: string;
  serviceLevelErr: string;
  zScoreLabel: string;
  trendLabel: string;
  overstockLabel: string;
  fcErrLabel: string;
  fcBiasLabel: string;
  timeoutLabel: string;
  nonnegativeErr: string;
  timeoutErr: string;
  notConfigured: string;
  saveBtn: string;
  savingBtn: string;
  saveSuccess: string;
  saveError: string;
  lastUpdatedLabel: string;
  byUserPrefix: string;
  forbiddenCode: string;
  forbiddenTitle: string;
  forbiddenDesc: string;
  forbiddenBtn: string;
  roleLabels: Record<Role, { title: string; sub: string }>;
}

export const TRANSLATIONS: Record<Language, TranslationDict> = {
  vi: {
    langLabel: 'Tiếng Việt',
    systemName: 'Hệ thống Quản lý Tồn kho & Lập kế hoạch Nhu cầu',
    systemShort: 'Inventory & Demand',
    scopeBadge: 'Cửa hàng S01 · Kho trung tâm W01',
    loginTitle: 'Đăng nhập hệ thống',
    usernameLabel: 'Tên đăng nhập hoặc email',
    usernamePlaceholder: 'Nhập tên đăng nhập hoặc email',
    passwordLabel: 'Mật khẩu',
    passwordPlaceholder: 'Nhập mật khẩu',
    loginBtn: 'Đăng nhập',
    loginLoading: 'Đang đăng nhập...',
    loginError: 'Tên đăng nhập/email hoặc mật khẩu không đúng.',
    loginUnavailable: 'Chưa đăng nhập được. Hãy kiểm tra backend đang chạy và thử lại.',
    loginDisabled: 'Tài khoản này đã bị vô hiệu hóa.',
    navSettings: 'Cấu hình kế hoạch',
    navLogout: 'Đăng xuất',
    pageTitle: 'Cấu hình kế hoạch',
    loadingSettings: 'Đang tải cấu hình kế hoạch...',
    loadError: 'Không thể tải cấu hình kế hoạch từ máy chủ.',
    retryBtn: 'Thử lại',
    readonlyBadge: 'Chỉ xem',
    readonlyNotice: 'Bạn đang xem cấu hình đang áp dụng ở chế độ chỉ đọc. Chỉ Store Owner mới có quyền chỉnh sửa.',
    secRop: 'Tham số Mức phục vụ & Hệ số an toàn',
    secD8: 'Ngưỡng cảnh báo & Phiên làm việc',
    serviceLevelLabel: 'Service Level (%)',
    serviceLevelErr: 'Nhập giá trị lớn hơn 50% và tối đa 99,99%.',
    zScoreLabel: 'Z-score',
    trendLabel: 'Ngưỡng đột biến xu hướng',
    overstockLabel: 'Ngưỡng tồn kho dư thừa (%)',
    fcErrLabel: 'Ngưỡng sai số dự báo (%)',
    fcBiasLabel: 'Ngưỡng lệch dự báo (%)',
    timeoutLabel: 'Thời gian chờ hết phiên (phút)',
    nonnegativeErr: 'Giá trị phải là số không âm (≥ 0) hoặc để trống.',
    timeoutErr: 'Thời gian chờ phải là số nguyên dương (≥ 1 phút).',
    notConfigured: 'Chưa cấu hình',
    saveBtn: 'Lưu cấu hình',
    savingBtn: 'Đang lưu...',
    saveSuccess: 'Đã lưu cấu hình kế hoạch và ghi nhận vào lịch sử thay đổi.',
    saveError: 'Lưu cấu hình thất bại. Vui lòng kiểm tra lại dữ liệu hoặc thử lại sau.',
    lastUpdatedLabel: 'Cập nhật gần nhất',
    byUserPrefix: 'bởi ID người dùng',
    forbiddenCode: '403 Forbidden',
    forbiddenTitle: 'Bạn không có quyền truy cập trang Cấu hình kế hoạch',
    forbiddenDesc: 'Tài khoản của bạn không có quyền truy cập trang này. Vui lòng liên hệ quản trị viên nếu cần hỗ trợ.',
    forbiddenBtn: 'Quay lại màn Đăng nhập',
    roleLabels: {
      STORE_OWNER: { title: 'Store Owner', sub: 'System Admin' },
      DEMAND_PLANNER: { title: 'Demand Planner', sub: 'Phân tích nhu cầu' },
      INVENTORY_AND_WAREHOUSE_MANAGER: { title: 'Inv. & Warehouse Manager', sub: 'Quản lý kho & tồn kho' },
      STORE_STAFF: { title: 'Store Staff', sub: 'Nhân viên cửa hàng S01' },
    },
  },
  en: {
    langLabel: 'English',
    systemName: 'Inventory & Demand Planning System',
    systemShort: 'Inventory & Demand',
    scopeBadge: 'Store S01 · Central Warehouse W01',
    loginTitle: 'Sign in to your account',
    usernameLabel: 'Username or email',
    usernamePlaceholder: 'Enter username or email',
    passwordLabel: 'Password',
    passwordPlaceholder: 'Enter your password',
    loginBtn: 'Sign in',
    loginLoading: 'Signing in...',
    loginError: 'Incorrect username/email or password.',
    loginUnavailable: 'Unable to sign in. Check that the backend is running and try again.',
    loginDisabled: 'This account has been deactivated.',
    navSettings: 'Planning Settings',
    navLogout: 'Sign out',
    pageTitle: 'Planning Settings',
    loadingSettings: 'Loading planning settings...',
    loadError: 'Unable to load planning settings from the server.',
    retryBtn: 'Retry',
    readonlyBadge: 'View only',
    readonlyNotice: 'You are viewing active planning settings in read-only mode. Only Store Owner can modify these values.',
    secRop: 'Service Level & Safety Factor',
    secD8: 'Alert Thresholds & Session Timeout',
    serviceLevelLabel: 'Service Level (%)',
    serviceLevelErr: 'Enter a value greater than 50% and no more than 99.99%.',
    zScoreLabel: 'Z-score',
    trendLabel: 'Trend Spike Threshold',
    overstockLabel: 'Overstock Threshold (%)',
    fcErrLabel: 'Forecast Error Threshold (%)',
    fcBiasLabel: 'Forecast Bias Threshold (%)',
    timeoutLabel: 'Session Idle Timeout (min)',
    nonnegativeErr: 'Value must be a non-negative number (≥ 0) or blank.',
    timeoutErr: 'Timeout must be a positive integer (≥ 1 minute).',
    notConfigured: 'Not configured',
    saveBtn: 'Save Settings',
    savingBtn: 'Saving...',
    saveSuccess: 'Planning settings saved and recorded in the change log.',
    saveError: 'Failed to save planning settings. Please verify your inputs or try again.',
    lastUpdatedLabel: 'Last updated',
    byUserPrefix: 'by user ID',
    forbiddenCode: '403 Forbidden',
    forbiddenTitle: 'You do not have permission to access Planning Settings',
    forbiddenDesc: 'Your account does not have permission to access this page. Please contact an administrator if you need access.',
    forbiddenBtn: 'Back to Sign in',
    roleLabels: {
      STORE_OWNER: { title: 'Store Owner', sub: 'System Admin' },
      DEMAND_PLANNER: { title: 'Demand Planner', sub: 'Demand Analysis' },
      INVENTORY_AND_WAREHOUSE_MANAGER: { title: 'Inv. & Warehouse Manager', sub: 'Warehouse & Stock' },
      STORE_STAFF: { title: 'Store Staff', sub: 'Store S01 Operations' },
    },
  },
  'zh-CN': {
    langLabel: '中文（简体）',
    systemName: '库存与需求计划管理系统',
    systemShort: '库存与需求计划',
    scopeBadge: '门店 S01 · 中心仓 W01',
    loginTitle: '登录系统',
    usernameLabel: '用户名或邮箱',
    usernamePlaceholder: '请输入用户名或邮箱',
    passwordLabel: '密码',
    passwordPlaceholder: '请输入密码',
    loginBtn: '登录',
    loginLoading: '正在登录...',
    loginError: '用户名/邮箱或密码错误。',
    loginUnavailable: '暂时无法登录。请确认后端服务已启动后重试。',
    loginDisabled: '该账号已被停用。',
    navSettings: '计划设置',
    navLogout: '退出登录',
    pageTitle: '计划设置',
    loadingSettings: '正在加载计划设置...',
    loadError: '无法从服务器加载计划设置。',
    retryBtn: '重试',
    readonlyBadge: '仅查看',
    readonlyNotice: '您正在以只读模式查看当前生效的计划设置。仅 Store Owner 可修改参数。',
    secRop: '服务水平与安全系数',
    secD8: '告警阈值与会话超时',
    serviceLevelLabel: 'Service Level (%)',
    serviceLevelErr: '请输入大于 50% 且不超过 99.99% 的值。',
    zScoreLabel: 'Z-score',
    trendLabel: '趋势突增阈值',
    overstockLabel: '库存积压阈值 (%)',
    fcErrLabel: '预测误差阈值 (%)',
    fcBiasLabel: '预测偏差阈值 (%)',
    timeoutLabel: '会话空闲超时（分钟）',
    nonnegativeErr: '数值必须为非负数 (≥ 0) 或留空。',
    timeoutErr: '超时时间必须为正整数（≥ 1 分钟）。',
    notConfigured: '未配置',
    saveBtn: '保存设置',
    savingBtn: '正在保存...',
    saveSuccess: '计划设置已保存，并已记录至变更日志。',
    saveError: '保存设置失败，请检查输入或稍后重试。',
    lastUpdatedLabel: '最近更新',
    byUserPrefix: '操作人 ID',
    forbiddenCode: '403 Forbidden',
    forbiddenTitle: '您无权访问计划设置页面',
    forbiddenDesc: '您的账号无权访问此页面。如需权限，请联系系统管理员。',
    forbiddenBtn: '返回登录',
    roleLabels: {
      STORE_OWNER: { title: 'Store Owner', sub: '系统管理员' },
      DEMAND_PLANNER: { title: 'Demand Planner', sub: '需求计划员' },
      INVENTORY_AND_WAREHOUSE_MANAGER: { title: 'Inv. & Warehouse Manager', sub: '仓储与库存管理' },
      STORE_STAFF: { title: 'Store Staff', sub: '门店 S01 员工' },
    },
  },
};

export function formatNumberForLang(num: number, lang: Language, decimals?: number): string {
  const raw = decimals !== undefined ? num.toFixed(decimals) : String(num);
  return lang === 'vi' ? raw.replace('.', ',') : raw.replace(',', '.');
}

export function parseLocalizedNumber(input: string): number {
  const trimmed = input.trim().replace(',', '.');
  if (!trimmed || !/^-?\d+(\.\d+)?$/.test(trimmed)) return NaN;
  return Number(trimmed);
}

export function formatDateTimeForLang(iso: string | null, lang: Language): string {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  const locale = lang === 'vi' ? 'vi-VN' : lang === 'zh-CN' ? 'zh-CN' : 'en-US';
  return new Intl.DateTimeFormat(locale, {
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
  }).format(d);
}

const catalogVi = {
  products: 'Danh mục sản phẩm', suppliers: 'Nhà cung cấp', imports: 'Nhập dữ liệu', search: 'Tìm theo mã SKU hoặc tên',
  searchAction: 'Tìm', all: 'Tất cả nhóm', category: 'Nhóm', sku: 'Mã SKU', name: 'Tên sản phẩm', type: 'Loại sản phẩm', price: 'Giá',
  color: 'Màu', size: 'Size', style: 'Mẫu', status: 'Trạng thái', active: 'Đang hoạt động', inactive: 'Ngừng hoạt động',
  details: 'Chi tiết', back: 'Quay lại', save: 'Lưu', saved: 'Đã lưu', loading: 'Đang tải…', retry: 'Thử lại',
  error: 'Không thể tải dữ liệu.', saveError: 'Không thể lưu thay đổi.', empty: 'Không tìm thấy dữ liệu.',
  prev: 'Trước', next: 'Sau', assumed: 'Giả định', synthetic: 'Mô phỏng', manual: 'Đã hiệu chỉnh',
  source: 'Nguồn dữ liệu', typeHelp: 'Thay đổi loại sản phẩm áp dụng cho mọi SKU cùng mẫu.',
  supplierCode: 'Mã nhà cung cấp', supplierName: 'Tên nhà cung cấp', lead: 'Thời gian cung ứng (ngày)', preferred: 'Ưu tiên',
  imported: 'Đã nhập dữ liệu mẫu', importAction: 'Nhập dữ liệu mẫu', importError: 'Không thể nhập dữ liệu mẫu.',
  waiting: 'Chưa nhập dữ liệu mẫu', demand: 'Bản ghi bán hàng', store: 'Bản ghi tồn S01', warehouse: 'Bản ghi tồn W01',
  period: 'Khoảng dữ liệu bán hàng', importedAt: 'Thời điểm nhập',
  contactName: 'Người liên hệ', contactEmail: 'Email liên hệ', phone: 'Số điện thoại',
  addSupplier: 'Thêm nhà cung cấp', remove: 'Xóa', setPreferred: 'Đặt làm ưu tiên',
  defaultLeadTime: 'Lead time mặc định (ngày)', leadTimeRange: 'Khoảng lead time (ngày)', avgLeadTime: 'Lead time TB',
  avgUnitCost: 'Giá vốn TB', missingLeadTime: 'Thiếu lead time', compareSuppliers: 'So sánh nhà cung cấp', sortBy: 'Sắp xếp theo',
  linkSupplier: 'Gắn nhà cung cấp', cutoffTime: 'Giờ chốt đơn', receivingDays: 'Ngày nhận hàng', unitCost: 'Giá nhập',
  duplicateSupplier: 'Mã nhà cung cấp đã tồn tại.', supplierInUse: 'Không thể xóa nhà cung cấp đã phát sinh giao dịch kho.',
  supplierLinked: 'Nhà cung cấp này đã được gắn với sản phẩm.',
  uploadTitle: 'Tải tệp dữ liệu (CSV)', uploadEntity: 'Loại dữ liệu', uploadFile: 'Chọn tệp CSV',
  uploadAction: 'Tải lên và kiểm tra', uploadSuccess: 'Đã nhập thành công', uploadRows: 'dòng dữ liệu.',
  uploadFailed: 'Dữ liệu không hợp lệ. Vui lòng kiểm tra các lỗi sau:',
  entities: {
    products: 'Danh mục sản phẩm', suppliers: 'Nhà cung cấp', product_suppliers: 'Liên kết SKU – Nhà cung cấp',
    store_inventory: 'Tồn kho cửa hàng (S01)', warehouse_inventory: 'Tồn kho kho trung tâm (W01)', historical_demand: 'Lịch sử bán hàng (S01)',
  },
  types: { T_SHIRT: 'Áo thun', POLO: 'Áo polo', SHIRT: 'Áo sơ mi', HOODIE: 'Áo hoodie', JACKET: 'Áo khoác', PANTS: 'Quần dài', SHORTS: 'Quần short' },
};

export const CATALOG_TRANSLATIONS: Record<Language, typeof catalogVi> = {
  vi: catalogVi,
  en: {
    products: 'Product catalog', suppliers: 'Suppliers', imports: 'Data import', search: 'Search by SKU or name',
    searchAction: 'Search', all: 'All categories', category: 'Category', sku: 'SKU', name: 'Product name', type: 'Product type', price: 'Price',
    color: 'Color', size: 'Size', style: 'Style', status: 'Status', active: 'Active', inactive: 'Inactive',
    details: 'Details', back: 'Back', save: 'Save', saved: 'Saved', loading: 'Loading…', retry: 'Retry',
    error: 'Could not load data.', saveError: 'Could not save changes.', empty: 'No data found.',
    prev: 'Previous', next: 'Next', assumed: 'Assumed', synthetic: 'Simulated', manual: 'Edited',
    source: 'Data source', typeHelp: 'Changing the product type applies to all SKUs of this style.',
    supplierCode: 'Supplier code', supplierName: 'Supplier name', lead: 'Lead time (days)', preferred: 'Preferred',
    imported: 'Sample data imported', importAction: 'Import sample data', importError: 'Could not import sample data.',
    waiting: 'Sample data pending', demand: 'Sales records', store: 'S01 stock records', warehouse: 'W01 stock records',
    period: 'Sales data period', importedAt: 'Imported at',
    contactName: 'Contact name', contactEmail: 'Contact email', phone: 'Phone',
    addSupplier: 'Add supplier', remove: 'Remove', setPreferred: 'Set preferred',
    defaultLeadTime: 'Default lead time (days)', leadTimeRange: 'Lead time range (days)', avgLeadTime: 'Avg lead time',
    avgUnitCost: 'Avg unit cost', missingLeadTime: 'Missing lead time', compareSuppliers: 'Supplier comparison', sortBy: 'Sort by',
    linkSupplier: 'Link supplier', cutoffTime: 'Order cut-off', receivingDays: 'Receiving days', unitCost: 'Unit cost',
    duplicateSupplier: 'Supplier code already exists.', supplierInUse: 'Cannot delete a supplier with recorded stock movements.',
    supplierLinked: 'This supplier is already linked to the product.',
    uploadTitle: 'Upload data file (CSV)', uploadEntity: 'Data type', uploadFile: 'Select CSV file',
    uploadAction: 'Upload and validate', uploadSuccess: 'Successfully imported', uploadRows: 'row(s).',
    uploadFailed: 'Validation failed. Please fix the following errors:',
    entities: {
      products: 'Product catalog', suppliers: 'Suppliers', product_suppliers: 'Product–Supplier links',
      store_inventory: 'Store inventory (S01)', warehouse_inventory: 'Warehouse inventory (W01)', historical_demand: 'Historical sales (S01)',
    },
    types: { T_SHIRT: 'T-shirt', POLO: 'Polo', SHIRT: 'Shirt', HOODIE: 'Hoodie', JACKET: 'Jacket', PANTS: 'Pants', SHORTS: 'Shorts' },
  },
  'zh-CN': {
    products: '商品目录', suppliers: '供应商', imports: '数据导入', search: '按 SKU 或名称搜索',
    searchAction: '搜索', all: '全部类别', category: '类别', sku: 'SKU 编码', name: '商品名称', type: '商品类型', price: '价格',
    color: '颜色', size: '尺码', style: '款式', status: '状态', active: '启用', inactive: '停用',
    details: '详情', back: '返回', save: '保存', saved: '已保存', loading: '加载中…', retry: '重试',
    error: '无法加载数据。', saveError: '无法保存更改。', empty: '未找到数据。',
    prev: '上一页', next: '下一页', assumed: '假定', synthetic: '模拟', manual: '已修改',
    source: '数据来源', typeHelp: '修改商品类型会应用到同款的全部 SKU。',
    supplierCode: '供应商编码', supplierName: '供应商名称', lead: '交货周期（天）', preferred: '首选',
    imported: '示例数据已导入', importAction: '导入示例数据', importError: '无法导入示例数据。',
    waiting: '尚未导入示例数据', demand: '销售记录', store: 'S01 库存记录', warehouse: 'W01 库存记录',
    period: '销售数据日期范围', importedAt: '导入时间',
    contactName: '联系人', contactEmail: '联系邮箱', phone: '电话',
    addSupplier: '新增供应商', remove: '删除', setPreferred: '设为首选',
    defaultLeadTime: '默认交货周期（天）', leadTimeRange: '交货周期范围（天）', avgLeadTime: '平均交货周期',
    avgUnitCost: '平均成本', missingLeadTime: '缺少交货周期', compareSuppliers: '供应商对比', sortBy: '排序方式',
    linkSupplier: '关联供应商', cutoffTime: '截单时间', receivingDays: '收货日', unitCost: '采购成本',
    duplicateSupplier: '供应商编码已存在。', supplierInUse: '该供应商已有库存交易记录，无法删除。',
    supplierLinked: '该供应商已关联此商品。',
    uploadTitle: '上传数据文件（CSV）', uploadEntity: '数据类型', uploadFile: '选择 CSV 文件',
    uploadAction: '上传并校验', uploadSuccess: '成功导入', uploadRows: '行数据。',
    uploadFailed: '数据校验失败，请修正以下错误：',
    entities: {
      products: '商品目录', suppliers: '供应商', product_suppliers: 'SKU 与供应商关联',
      store_inventory: '门店库存（S01）', warehouse_inventory: '中心仓库存（W01）', historical_demand: '历史销量（S01）',
    },
    types: { T_SHIRT: 'T 恤', POLO: '马球衫', SHIRT: '衬衫', HOODIE: '连帽衫', JACKET: '夹克', PANTS: '长裤', SHORTS: '短裤' },
  },
};

const inventoryVi = {
  stock: 'Tồn kho', transactions: 'Giao dịch tồn kho', location: 'Địa điểm', allLocations: 'Tất cả địa điểm',
  onHand: 'Tồn thực tế', available: 'Có thể xuất', reserved: 'Đã giữ', incoming: 'Đang về', opening: 'Ngày tồn đầu kỳ',
  record: 'Ghi giao dịch', quantity: 'Số lượng', note: 'Lý do / ghi chú', postedAt: 'Thời điểm', by: 'Người ghi',
  from: 'Từ', to: 'Đến', kind: 'Loại giao dịch', allKinds: 'Tất cả giao dịch',
  start: 'Từ ngày', end: 'Đến ngày', apply: 'Lọc', cancel: 'Hủy',
  noStock: 'Không có dữ liệu tồn kho phù hợp.', noMovements: 'Không có giao dịch phù hợp.',
  invalidDates: 'Ngày bắt đầu phải trước hoặc bằng ngày kết thúc.',
  insufficient: 'Số lượng xuất vượt quá tồn có thể xuất.', inactive: 'SKU này đã ngừng hoạt động.',
  noteRequired: 'Nhập lý do hoặc ghi chú.',
  supplier: 'Nhà cung cấp', selectSupplier: 'Chọn nhà cung cấp', supplierRequired: 'Vui lòng chọn nhà cung cấp khi nhập kho W01.',
  kinds: { RECEIPT: 'Nhập kho', ISSUE: 'Xuất kho', TRANSFER: 'Điều chuyển', ADJUSTMENT: 'Điều chỉnh kiểm kê' },
  adjustDirection: 'Hướng điều chỉnh', adjustIn: 'Tăng tồn (+)', adjustOut: 'Giảm tồn (-)',
};

export const INVENTORY_TRANSLATIONS: Record<Language, typeof inventoryVi> = {
  vi: inventoryVi,
  en: {
    stock: 'Inventory', transactions: 'Inventory transactions', location: 'Location', allLocations: 'All locations',
    onHand: 'On hand', available: 'Available', reserved: 'Reserved', incoming: 'Incoming', opening: 'Opening stock date',
    record: 'Post transaction', quantity: 'Quantity', note: 'Reason / note', postedAt: 'Posted at', by: 'Posted by',
    from: 'From', to: 'To', kind: 'Transaction type', allKinds: 'All transactions',
    start: 'Start date', end: 'End date', apply: 'Apply filters', cancel: 'Cancel',
    noStock: 'No matching stock records.', noMovements: 'No matching transactions.',
    invalidDates: 'Start date must be on or before the end date.', insufficient: 'The quantity exceeds available stock.',
    inactive: 'This SKU is inactive.', noteRequired: 'Enter a reason or note.',
    supplier: 'Supplier', selectSupplier: 'Select supplier', supplierRequired: 'Please select a supplier for W01 receipts.',
    kinds: { RECEIPT: 'Receipt', ISSUE: 'Issue', TRANSFER: 'Transfer', ADJUSTMENT: 'Adjustment' },
    adjustDirection: 'Adjustment direction', adjustIn: 'Increase stock (+)', adjustOut: 'Decrease stock (-)',
  },
  'zh-CN': {
    stock: '库存', transactions: '库存交易', location: '地点', allLocations: '全部地点',
    onHand: '现有库存', available: '可用库存', reserved: '已预留', incoming: '在途', opening: '期初库存日期',
    record: '登记交易', quantity: '数量', note: '原因 / 备注', postedAt: '登记时间', by: '登记人',
    from: '来源', to: '去向', kind: '交易类型', allKinds: '全部交易', start: '开始日期', end: '结束日期',
    apply: '筛选', cancel: '取消', noStock: '没有符合条件的库存。', noMovements: '没有符合条件的交易。',
    invalidDates: '开始日期不得晚于结束日期。', insufficient: '出库数量超过可用库存。',
    inactive: '此 SKU 已停用。', noteRequired: '请输入原因或备注。',
    supplier: '供应商', selectSupplier: '选择供应商', supplierRequired: 'W01 入库必须选择供应商。',
    kinds: { RECEIPT: '入库', ISSUE: '出库', TRANSFER: '调拨', ADJUSTMENT: '盘点调整' },
    adjustDirection: '调整方向', adjustIn: '增加库存 (+)', adjustOut: '减少库存 (-)',
  },
};

const forecastVi = {
  forecast: 'Dự báo nhu cầu', evaluation: 'Đánh giá dự báo', scenarios: 'Kịch bản lập kế hoạch', sku: 'Chọn SKU',
  period: 'Số ngày dự báo', cutoff: 'Ngày chốt dữ liệu', method: 'Phương pháp', run: 'Chạy dự báo',
  history: 'Lịch sử bán hàng', sales: 'Đã bán', day: 'Ngày', baseline: 'Dự báo gốc', projected: 'Dự báo kịch bản',
  total: 'Tổng dự báo', delta: 'Chênh lệch', latest: 'Dữ liệu gần nhất', training: 'Dữ liệu dùng để tính',
  event: 'Khoảng ngày điều chỉnh', eventStart: 'Điều chỉnh từ ngày', eventEnd: 'Điều chỉnh đến ngày',
  adjustment: 'Điều chỉnh nhu cầu (%)', simulation: 'Giả định kịch bản', name: 'Tên kịch bản',
  saveScenario: 'Lưu kịch bản', inspect: 'Xem kịch bản', rename: 'Đổi tên', testDays: 'Số ngày kiểm tra',
  runEvaluation: 'Đánh giá', holdout: 'Giai đoạn đối chiếu', actual: 'Bán thực tế', mae: 'Sai số tuyệt đối TB (sp)',
  wape: 'Sai số tuyệt đối (%)', bias: 'Độ lệch (%)', noHistory: 'SKU chưa có lịch sử bán hàng tại S01.',
  notEnough: 'Chuỗi dữ liệu liền ngày chưa đủ cho phương pháp hoặc giai đoạn kiểm tra đã chọn.',
  invalidEvent: 'Hai ngày điều chỉnh phải hợp lệ và nằm trong khoảng dự báo.',
  duplicate: 'Tên kịch bản đã được dùng.', noCases: 'Chưa có kịch bản đã lưu.', invalidName: 'Nhập tên kịch bản.',
  zeroVolume: 'Tỷ lệ sai số và độ lệch cần tổng bán thực tế lớn hơn 0.',
  sourceNote: 'Nguồn là đơn đã giao. Ngày có số 0 có thể thiếu đơn khớp. Dữ liệu chưa xác định được nhu cầu bị mất do hết hàng.',
  testNote: 'Mô hình được tính đến ngày chốt, sau đó đối chiếu với các ngày tiếp theo.',
  testOptions: { 7: '7 ngày', 14: '14 ngày', 21: '21 ngày', 30: '30 ngày (1 tháng)', 90: '90 ngày (1 quý / 3 tháng)', 180: '180 ngày (2 quý / 6 tháng)' } as Record<number, string>,
  bestMethod: 'Tốt nhất', createdBy: 'Người tạo', forecastWindow: 'Cửa sổ dự báo', eventSection: 'Điều chỉnh sự kiện / khuyến mãi',
  tabBySku: 'Theo từng SKU', tabByCategory: 'Theo danh mục × chân trời', category: 'Danh mục', skuCount: 'Số SKU',
  compareScenarios: 'So sánh 2 kịch bản', scenarioA: 'Kịch bản A', scenarioB: 'Kịch bản B', compareRun: 'So sánh', diffLabel: 'Chênh lệch (B − A)',
  methods: { MEAN_7: 'Trung bình 7 ngày', MEAN_28: 'Trung bình 28 ngày', WEEKDAY_28: 'Theo thứ trong tuần (28 ngày)' },
};

export const FORECAST_TRANSLATIONS: Record<Language, typeof forecastVi> = {
  vi: forecastVi,
  en: {
    forecast: 'Demand forecast', evaluation: 'Forecast evaluation', scenarios: 'Planning scenarios', sku: 'Choose SKU',
    period: 'Forecast days', cutoff: 'Data cutoff date', method: 'Method', run: 'Run forecast',
    history: 'Sales history', sales: 'Units sold', day: 'Date', baseline: 'Baseline forecast', projected: 'Scenario forecast',
    total: 'Forecast total', delta: 'Difference', latest: 'Latest available data', training: 'Training window',
    event: 'Adjustment dates', eventStart: 'Adjust from', eventEnd: 'Adjust through',
    adjustment: 'Demand adjustment (%)', simulation: 'Scenario assumptions', name: 'Scenario name',
    saveScenario: 'Save scenario', inspect: 'View scenario', rename: 'Rename', testDays: 'Test days',
    runEvaluation: 'Evaluate', holdout: 'Holdout period', actual: 'Actual sales', mae: 'Mean absolute error (units)',
    wape: 'Weighted absolute error (%)', bias: 'Bias (%)', noHistory: 'This SKU has no sales history at S01.',
    notEnough: 'The selected method or test period needs a longer run of consecutive daily records.',
    invalidEvent: 'Enter both adjustment dates in order and within the forecast period.',
    duplicate: 'This scenario name is already in use.', noCases: 'No saved scenarios.', invalidName: 'Enter a scenario name.',
    zeroVolume: 'Percentage error and bias require positive total actual sales.',
    sourceNote: 'The source contains delivered orders. A zero may indicate no matching order. Unmet demand from stockouts is unknown.',
    testNote: 'Each model is fitted through the cutoff date and scored against the following days.',
    testOptions: { 7: '7 days', 14: '14 days', 21: '21 days', 30: '30 days (1 month)', 90: '90 days (1 quarter / 3 months)', 180: '180 days (2 quarters / 6 months)' } as Record<number, string>,
    bestMethod: 'Best', createdBy: 'Created by', forecastWindow: 'Forecast window', eventSection: 'Event / promotion adjustment',
    tabBySku: 'By SKU', tabByCategory: 'By category × horizon', category: 'Category', skuCount: 'SKUs',
    compareScenarios: 'Compare 2 scenarios', scenarioA: 'Scenario A', scenarioB: 'Scenario B', compareRun: 'Compare', diffLabel: 'Difference (B − A)',
    methods: { MEAN_7: '7-day mean', MEAN_28: '28-day mean', WEEKDAY_28: 'Day of week (28 days)' },
  },
  'zh-CN': {
    forecast: '需求预测', evaluation: '预测评估', scenarios: '计划情景', sku: '选择 SKU',
    period: '预测天数', cutoff: '数据截止日期', method: '预测方法', run: '运行预测',
    history: '销售历史', sales: '销量', day: '日期', baseline: '基准预测', projected: '情景预测',
    total: '预测总量', delta: '差异', latest: '最新数据', training: '训练区间',
    event: '调整日期范围', eventStart: '调整起始日期', eventEnd: '调整结束日期',
    adjustment: '需求调整（%）', simulation: '情景假设', name: '情景名称',
    saveScenario: '保存情景', inspect: '查看情景', rename: '重命名', testDays: '测试天数',
    runEvaluation: '开始评估', holdout: '留出测试区间', actual: '实际销量', mae: '平均绝对误差（件）',
    wape: '加权绝对误差（%）', bias: '偏差（%）', noHistory: '该 SKU 在 S01 暂无销售历史。',
    notEnough: '所选方法或测试区间需要更多连续的每日记录。', invalidEvent: '请按顺序填写预测区间内的两个调整日期。',
    duplicate: '该情景名称已被使用。', noCases: '暂无已保存情景。', invalidName: '请输入情景名称。',
    zeroVolume: '实际总销量大于零时才计算百分比误差和偏差。',
    sourceNote: '数据来自已送达订单。零值可能表示没有匹配订单。缺货导致的未满足需求未知。',
    testNote: '模型使用截止日及以前的数据，随后与之后的实际销量对照。',
    testOptions: { 7: '7 天', 14: '14 天', 21: '21 天', 30: '30 天（1 个月）', 90: '90 天（1 季度 / 3 个月）', 180: '180 天（2 季度 / 6 个月）' } as Record<number, string>,
    bestMethod: '最佳', createdBy: '创建人', forecastWindow: '预测窗口', eventSection: '活动 / 促销调整',
    tabBySku: '按单个 SKU', tabByCategory: '按品类 × 周期', category: '品类', skuCount: 'SKU 数量',
    compareScenarios: '对比两个情景', scenarioA: '情景 A', scenarioB: '情景 B', compareRun: '开始对比', diffLabel: '差异 (B − A)',
    methods: { MEAN_7: '7 日均值', MEAN_28: '28 日均值', WEEKDAY_28: '按星期几（28 日）' },
  },
};

const replenishVi = {
  planning: 'Safety Stock và ROP', risks: 'Rủi ro tồn kho', transfers: 'Bổ sung và điều chuyển',
  safety: 'Tồn an toàn', point: 'Điểm đặt lại', available: 'Có thể xuất tại S01', position: 'Vị thế tồn S01',
  warehouse: 'Có thể xuất tại W01', lead: 'Thời gian cung ứng (ngày)', average: 'Bán trung bình / ngày',
  deviation: 'Độ lệch chuẩn mẫu', history: 'Lịch sử bán hàng', historyDays: 'Số ngày có dữ liệu', recalculate: 'Tính lại',
  pending: 'Đang chờ xử lý', need: 'Thiếu sau yêu cầu đang chờ', suggested: 'Đề xuất chuyển', risk: 'Rủi ro',
  anyRisk: 'Tất cả mức', anyStatus: 'Tất cả trạng thái', newRequest: 'Tạo yêu cầu chuyển', request: 'Gửi yêu cầu',
  direction: 'Tuyến điều chuyển', quantity: 'Số lượng', note: 'Lý do / ghi chú', requester: 'Người yêu cầu',
  requested: 'Thời điểm gửi', confirmed: 'Xác nhận bởi', decided: 'Xử lý bởi', status: 'Trạng thái',
  confirm: 'Xác nhận', approve: 'Phê duyệt và chuyển tồn', reject: 'Từ chối', rejectReason: 'Lý do từ chối',
  cancel: 'Hủy', posted: 'Đã chuyển tồn', noRequests: 'Chưa có yêu cầu phù hợp.', noPlan: 'Chưa có SKU phù hợp.',
  invalidStatus: 'Yêu cầu đã đổi trạng thái. Tải lại rồi kiểm tra.', insufficient: 'W01 không đủ tồn khả dụng để duyệt.',
  noteRequired: 'Nhập lý do hoặc ghi chú.', selectSKU: 'Chọn SKU để gửi yêu cầu.',
  modes: { LOW:'Thiếu hàng',OVERSTOCK:'Dư hàng',NORMAL:'Trong ngưỡng',UNAVAILABLE:'Thiếu dữ liệu' },
  statuses: { PENDING:'Chờ xác nhận',CONFIRMED:'Chờ phê duyệt',APPROVED:'Đã phê duyệt',REJECTED:'Đã từ chối' },
  warnings: { INVALID_SETTINGS:'Cấu hình kế hoạch thiếu hoặc không hợp lệ.',NO_LEAD_TIME:'Thiếu thời gian cung ứng của nhà cung cấp ưu tiên.',
    INSUFFICIENT_HISTORY:'Chưa đủ lịch sử bán hàng liền ngày.',STOCK_NOT_FOUND:'Chưa có tồn đầu kỳ tại địa điểm này.' },
  location: 'Địa điểm', allLocations: 'Tất cả địa điểm', suggestedOrder: 'Đề xuất bổ sung',
  daysOfCover: 'Số ngày tồn còn lại', nextOrderDate: 'Ngày đặt hợp lệ kế tiếp', nextReceivingDate: 'Ngày nhận dự kiến',
};

export const REPLENISH_TRANSLATIONS: Record<Language, typeof replenishVi> = {
  vi: replenishVi,
  en: {
    planning:'Safety stock and ROP', risks:'Inventory risks', transfers:'Replenishment and transfers',
    safety:'Safety stock', point:'Reorder point', available:'S01 available', position:'S01 inventory position',
    warehouse:'W01 available', lead:'Supplier lead time (days)', average:'Mean daily sales', deviation:'Sample standard deviation',
    history:'Sales history', historyDays:'Days of data', recalculate:'Recalculate', pending:'Open requests',
    need:'Shortfall after open requests', suggested:'Suggested transfer', risk:'Risk', anyRisk:'All risk levels',
    anyStatus:'All statuses', newRequest:'New transfer request', request:'Submit request', direction:'Transfer route',
    quantity:'Quantity', note:'Reason / note', requester:'Requested by', requested:'Requested at', confirmed:'Confirmed by',
    decided:'Decided by', status:'Status', confirm:'Confirm', approve:'Approve and move stock', reject:'Reject',
    rejectReason:'Rejection reason', cancel:'Cancel', posted:'Stock moved', noRequests:'No matching requests.',
    noPlan:'No matching SKUs.', invalidStatus:'The request status changed. Reload and check again.',
    insufficient:'W01 has insufficient available stock for approval.', noteRequired:'Enter a reason or note.',
    selectSKU:'Choose a SKU to request a transfer.',
    modes: { LOW:'Below reorder point',OVERSTOCK:'Overstock',NORMAL:'Within limits',UNAVAILABLE:'Missing data' },
    statuses:{ PENDING:'Awaiting confirmation',CONFIRMED:'Awaiting approval',APPROVED:'Approved',REJECTED:'Rejected' },
    warnings:{ INVALID_SETTINGS:'Planning settings are missing or invalid.',NO_LEAD_TIME:'The preferred supplier has no usable lead time.',
      INSUFFICIENT_HISTORY:'Insufficient consecutive daily sales history.',STOCK_NOT_FOUND:'No opening stock record for this location.' },
    location: 'Location', allLocations: 'All locations', suggestedOrder: 'Suggested replenishment',
    daysOfCover: 'Days of cover', nextOrderDate: 'Next eligible order date', nextReceivingDate: 'Expected receiving date',
  },
  'zh-CN': {
    planning:'安全库存和再订货点', risks:'库存风险', transfers:'补货与调拨',
    safety:'安全库存', point:'再订货点', available:'S01 可用库存', position:'S01 库存头寸',
    warehouse:'W01 可用库存', lead:'供应商交货周期（天）', average:'日均销量', deviation:'样本标准差',
    history:'销售历史',historyDays:'数据天数',recalculate:'重新计算',pending:'待处理请求',
    need:'扣除待处理请求后的缺口',suggested:'建议调拨量',risk:'风险',anyRisk:'全部风险等级',anyStatus:'全部状态',
    newRequest:'新建调拨请求',request:'提交请求',direction:'调拨路线',quantity:'数量',note:'原因 / 备注',
    requester:'申请人',requested:'申请时间',confirmed:'确认人',decided:'处理人',status:'状态',confirm:'确认',
    approve:'批准并调拨库存',reject:'拒绝',rejectReason:'拒绝原因',cancel:'取消',posted:'库存已调拨',
    noRequests:'没有符合条件的请求。',noPlan:'没有符合条件的 SKU。',invalidStatus:'请求状态已变化，请刷新后查看。',
    insufficient:'W01 可用库存不足，无法批准。',noteRequired:'请输入原因或备注。',selectSKU:'请选择需要调拨的 SKU。',
    modes:{ LOW:'低于再订货点',OVERSTOCK:'库存过多',NORMAL:'正常',UNAVAILABLE:'缺少数据' },
    statuses:{ PENDING:'待确认',CONFIRMED:'待批准',APPROVED:'已批准',REJECTED:'已拒绝' },
    warnings:{ INVALID_SETTINGS:'计划设置缺失或无效。',NO_LEAD_TIME:'首选供应商没有可用的交货周期。',
      INSUFFICIENT_HISTORY:'连续每日销量历史不足。',STOCK_NOT_FOUND:'该地点暂无期初库存记录。' },
    location: '地点', allLocations: '全部地点', suggestedOrder: '建议补货量',
    daysOfCover: '预计可售天数', nextOrderDate: '下次可下单日期', nextReceivingDate: '预计收货日期',
  },
};

const workspaceVi = {
  dashboard:'Tổng quan', reports:'Báo cáo', notifications:'Thông báo', accounts:'Tài khoản và quyền', audit:'Nhật ký hệ thống',
  quick:'Truy cập nhanh', scope:'Phạm vi dữ liệu', dateRange:'Khoảng ngày báo cáo', report:'Loại báo cáo', run:'Xem báo cáo',
  export:'Tải CSV', from:'Từ ngày', to:'Đến ngày', all:'Tất cả', unread:'Chưa đọc', read:'Đã đọc',
  mark:'Đánh dấu đã đọc', markAll:'Đọc tất cả', emptyNotifications:'Chưa có thông báo.',
  accountAdd:'Tạo tài khoản', accountEdit:'Sửa tài khoản', username:'Tên đăng nhập', email:'Email', role:'Vai trò',
  password:'Mật khẩu', newPassword:'Mật khẩu mới (tùy chọn)', ownAccount:'Tài khoản hiện tại',
  accountExists:'Tên đăng nhập hoặc email đã được sử dụng.', invalidAccount:'Tên đăng nhập hoặc email chưa hợp lệ.',
  lockout:'Tài khoản hiện tại cần giữ quyền Store Owner.', invalidRange:'Chọn khoảng ngày hợp lệ, tối đa 366 ngày.',
  event:'Hoạt động', group:'Nhóm nhật ký', actor:'Người thực hiện', subject:'Đối tượng', old:'Trước', after:'Sau',
  skuCount:'Số SKU', units:'Số lượng', records:'Số bản ghi', day:'Ngày', noDates:'Chưa có lịch sử bán hàng tại S01.',
  activeDays:'Số ngày có bán', avgDaily:'TB/ngày', fromLocation:'Từ', toLocation:'Đến', supplier:'Nhà cung cấp',
  postedBy:'Người ghi nhận', requestedBy:'Người yêu cầu', decidedBy:'Người duyệt', note:'Ghi chú', totalUnits:'Tổng số lượng',
  reportKinds:{SALES:'Bán hàng S01',STOCK:'Tồn kho theo địa điểm',MOVEMENTS:'Giao dịch theo ngày',TRANSFERS:'Yêu cầu điều chuyển theo ngày gửi'},
  auditKinds:{ACCOUNT:'Tài khoản',SETTINGS:'Cấu hình kế hoạch',MOVEMENT:'Giao dịch tồn kho',TRANSFER:'Yêu cầu điều chuyển'},
  metrics:{salesSkus:'SKU có dữ liệu bán hàng',salesUnits:'Tổng số sản phẩm đã bán',scenarios:'Kịch bản đã lưu',
    stockS01:'Tồn khả dụng S01',stockW01:'Tồn khả dụng W01',inventorySkus:'SKU tại S01',
    lowRiskSkus:'SKU sắp hết hàng (LOW)',overstockSkus:'SKU dư tồn (OVERSTOCK)',
    openTransfers:'Điều chuyển đang chờ',approvedTransfers:'Điều chuyển đã duyệt'},
  events:{TRANSFER_CREATED:'Có yêu cầu điều chuyển mới',TRANSFER_CONFIRMED:'Yêu cầu đã được xác nhận',
    TRANSFER_APPROVED:'Yêu cầu đã duyệt, tồn đã chuyển',TRANSFER_REJECTED:'Yêu cầu đã bị từ chối',SCENARIO_SAVED:'Đã lưu kịch bản dự báo'},
  actions:{CREATED:'Tạo tài khoản',ROLE:'Đổi vai trò',ACTIVE:'Đổi trạng thái',PASSWORD_RESET:'Đặt lại mật khẩu',
    REQUESTED:'Gửi yêu cầu',CONFIRMED:'Xác nhận',APPROVED:'Phê duyệt',REJECTED:'Từ chối',RECEIPT:'Nhập kho',ISSUE:'Xuất kho',TRANSFER:'Điều chuyển',
    targetServiceLevel:'Service Level',zScore:'Z-score',trendSpikeThreshold:'Ngưỡng tăng xu hướng',
    overstockThresholdPct:'Ngưỡng dư hàng',forecastErrorThreshold:'Ngưỡng sai số dự báo',
    forecastBiasThreshold:'Ngưỡng độ lệch dự báo',sessionIdleTimeoutMin:'Thời gian chờ của phiên'},
};

export const WORKSPACE_TRANSLATIONS:Record<Language,typeof workspaceVi>={
  vi:workspaceVi,
  en:{
    dashboard:'Overview',reports:'Reports',notifications:'Notifications',accounts:'Accounts and roles',audit:'Activity log',
    quick:'Quick access',scope:'Data scope',dateRange:'Report period',report:'Report type',run:'View report',export:'Download CSV',
    from:'Start date',to:'End date',all:'All',unread:'Unread',read:'Read',mark:'Mark as read',markAll:'Mark all as read',
    emptyNotifications:'No notifications yet.',accountAdd:'Create account',accountEdit:'Edit account',username:'Username',email:'Email',
    role:'Role',password:'Password',newPassword:'New password (optional)',ownAccount:'Current account',
    accountExists:'This username or email is already in use.',invalidAccount:'Enter a valid username and email.',
    lockout:'The current account must retain Store Owner access.',invalidRange:'Choose a valid date range of up to 366 days.',
    event:'Activity',group:'Log category',actor:'Performed by',subject:'Item',old:'Before',after:'After',
    skuCount:'SKUs',units:'Quantity',records:'Records',day:'Date',noDates:'No sales history at S01.',
    activeDays:'Active sales days',avgDaily:'Avg / day',fromLocation:'From',toLocation:'To',supplier:'Supplier',
    postedBy:'Recorded by',requestedBy:'Requested by',decidedBy:'Decided by',note:'Note',totalUnits:'Total quantity',
    reportKinds:{SALES:'S01 sales',STOCK:'Stock by location',MOVEMENTS:'Daily inventory transactions',TRANSFERS:'Transfer requests by submission date'},
    auditKinds:{ACCOUNT:'Accounts',SETTINGS:'Planning settings',MOVEMENT:'Inventory transactions',TRANSFER:'Transfer requests'},
    metrics:{salesSkus:'SKUs with sales records',salesUnits:'Total units sold',scenarios:'Saved scenarios',stockS01:'Available stock at S01',
      stockW01:'Available stock at W01',inventorySkus:'SKUs at S01',lowRiskSkus:'Low-stock SKUs',overstockSkus:'Overstock SKUs',openTransfers:'Open transfers',approvedTransfers:'Approved transfers'},
    events:{TRANSFER_CREATED:'New transfer request',TRANSFER_CONFIRMED:'Transfer request confirmed',TRANSFER_APPROVED:'Transfer approved and stock moved',
      TRANSFER_REJECTED:'Transfer request rejected',SCENARIO_SAVED:'Forecast scenario saved'},
    actions:{CREATED:'Account created',ROLE:'Role changed',ACTIVE:'Status changed',PASSWORD_RESET:'Password reset',REQUESTED:'Request submitted',
      CONFIRMED:'Confirmed',APPROVED:'Approved',REJECTED:'Rejected',RECEIPT:'Receipt',ISSUE:'Issue',TRANSFER:'Transfer',
      targetServiceLevel:'Service level',zScore:'Z-score',trendSpikeThreshold:'Trend spike threshold',overstockThresholdPct:'Overstock threshold',
      forecastErrorThreshold:'Forecast error threshold',forecastBiasThreshold:'Forecast bias threshold',sessionIdleTimeoutMin:'Session idle timeout'},
  },
  'zh-CN':{
    dashboard:'概览',reports:'报表',notifications:'通知',accounts:'账号与权限',audit:'操作日志',
    quick:'快捷入口',scope:'数据范围',dateRange:'报表日期范围',report:'报表类型',run:'查看报表',export:'下载 CSV',
    from:'开始日期',to:'结束日期',all:'全部',unread:'未读',read:'已读',mark:'标记为已读',markAll:'全部标记为已读',
    emptyNotifications:'暂无通知。',accountAdd:'创建账号',accountEdit:'编辑账号',username:'用户名',email:'电子邮箱',
    role:'角色',password:'密码',newPassword:'新密码（可选）',ownAccount:'当前账号',accountExists:'用户名或邮箱已被使用。',
    invalidAccount:'请输入有效的用户名和邮箱。',lockout:'当前账号必须保留店主权限。',invalidRange:'请选择有效的日期范围，最多 366 天。',
    event:'操作',group:'日志分类',actor:'操作人',subject:'对象',old:'变更前',after:'变更后',
    skuCount:'SKU 数量',units:'数量',records:'记录数',day:'日期',noDates:'S01 暂无销售历史。',
    activeDays:'有销量天数',avgDaily:'日均销量',fromLocation:'来源',toLocation:'目标',supplier:'供应商',
    postedBy:'记录人',requestedBy:'申请人',decidedBy:'审批人',note:'备注',totalUnits:'总数量',
    reportKinds:{SALES:'S01 销售',STOCK:'各地点库存',MOVEMENTS:'每日库存交易',TRANSFERS:'按提交日期统计调拨申请'},
    auditKinds:{ACCOUNT:'账号',SETTINGS:'计划设置',MOVEMENT:'库存交易',TRANSFER:'调拨申请'},
    metrics:{salesSkus:'有销售记录的 SKU',salesUnits:'总销量',scenarios:'已保存情景',stockS01:'S01 可用库存',stockW01:'W01 可用库存',
      inventorySkus:'S01 的 SKU 数量',lowRiskSkus:'低库存 SKU',overstockSkus:'库存过多 SKU',openTransfers:'待处理调拨',approvedTransfers:'已批准调拨'},
    events:{TRANSFER_CREATED:'新调拨申请',TRANSFER_CONFIRMED:'调拨申请已确认',TRANSFER_APPROVED:'调拨已批准，库存已更新',
      TRANSFER_REJECTED:'调拨申请已拒绝',SCENARIO_SAVED:'预测情景已保存'},
    actions:{CREATED:'已创建账号',ROLE:'已更改角色',ACTIVE:'已更改状态',PASSWORD_RESET:'已重置密码',REQUESTED:'已提交申请',
      CONFIRMED:'已确认',APPROVED:'已批准',REJECTED:'已拒绝',RECEIPT:'入库',ISSUE:'出库',TRANSFER:'调拨',
      targetServiceLevel:'服务水平',zScore:'Z 值',trendSpikeThreshold:'趋势激增阈值',overstockThresholdPct:'库存过多阈值',
      forecastErrorThreshold:'预测误差阈值',forecastBiasThreshold:'预测偏差阈值',sessionIdleTimeoutMin:'会话空闲超时'},
  },
};
