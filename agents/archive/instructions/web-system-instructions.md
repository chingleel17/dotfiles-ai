---
applyTo: '**'
---
# Laravel 10+ + PSR-12 命名方法規則

統整 **Laravel 官方慣例、PSR-12 規範、現代 PHP 社群最佳實務**，適用於 Laravel 10 以上專案。

---

## ✅ 1. 基本原則

- **遵守 PSR-12**，維持 PHP 社群一致性
- **使用 Laravel 官方慣例**，易於理解與維護
- **語意清楚，風格一致，可維護性高**

---

## 📝 2. 命名規則詳細

### A. 類別 Class

| 類型        | 範例                            | 規則                             |
|-------------|---------------------------------|----------------------------------|
| Controller  | `UserController`               | PascalCase + Controller 字尾    |
| Model       | `User`, `OrderItem`            | 單數 PascalCase                  |
| Migration   | `2025_07_01_000000_create_users_table` | snake_case + 說明     |
| Seeder      | `UserSeeder`                   | PascalCase + Seeder 字尾        |
| Factory     | `UserFactory`                  | PascalCase + Factory 字尾       |
| Request     | `StoreUserRequest`             | PascalCase + Request 字尾       |
| Resource    | `UserResource`                 | PascalCase + Resource 字尾      |
| Event       | `UserCreated`                  | PascalCase + 過去式/完成式      |
| Listener    | `SendWelcomeEmail`             | PascalCase + 動作描述           |
| Job         | `ProcessPodcast`               | PascalCase + 動作描述           |
| Policy      | `UserPolicy`                   | PascalCase + Policy 字尾        |

---

### B. 方法 Method

| 類型             | 範例                                  | 規則                                    |
|------------------|---------------------------------------|-----------------------------------------|
| Controller RESTful | `index`, `show`, `store`, `update`, `destroy` | 官方標準動詞 |
| 其他             | `calculateDiscount`, `sendEmailNotification` | camelCase，動詞開頭 + 清楚語意 |

---

### C. 變數 / 屬性 Variable / Property

- **使用 camelCase**
  - 範例：`$user`, `$orderItem`, `$discountAmount`

---

### D. 常數 Constant

- **使用全大寫 + 底線**
  - 範例：`STATUS_ACTIVE`, `DEFAULT_LIMIT`

---

### E. 資料表 Table

- **snake_case 複數**
  - 範例：`users`, `order_items`

---

### F. 欄位 Field

- **snake_case**
  - 範例：`user_id`, `created_at`, `updated_at`

---

### G. 路由 Route

| 類型         | 範例                   | 規則                           |
|--------------|------------------------|--------------------------------|
| API Resource | `/api/users/{user}`    | snake_case + 複數 resource 名稱 |

---

### H. Config Key

- **snake_case**
  - 範例：`cache.default`, `services.mailgun.domain`

---

### I. Translation Key

- **dot notation + snake_case**
  - 範例：`auth.failed`, `validation.required`

---

### J. Composer Namespace

- **PascalCase vendor + PascalCase package**
  - 範例：`Acme\BlogPackage`

---
### K. Controller 類別與方法命名規則

#### Controller Class
- PascalCase + Controller 結尾
- Resource 導向命名
  範例：`UserController`

#### Controller Methods
- RESTful Resource：
  - index, show, create, store, edit, update, destroy
- 非 RESTful：
  - camelCase 動詞 + 目標
  範例：`sendVerificationEmail`

---

### L. Service 類別與方法命名規則

#### Service Class
- PascalCase + Service 結尾
  範例：`PaymentService`

#### Service Methods
- camelCase，動詞開頭 + 功能語意
  範例：`calculateDiscount`, `processPayment`

---

#### 實務建議

- Controller 處理 request/response
- Service 處理商業邏輯
- 方法命名避免重複類別語意

## 🚀 3. PSR-12 重要摘要

- **4 空白縮排**
- **類別、大括號前後空行**
- **行長限制 120 字，建議 80 字換行**
- **方法命名 camelCase**
- **檔案以嚴格型別宣告開頭**
