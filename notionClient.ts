import { Client, isFullPage } from "@notionhq/client";
import { z } from "zod";

// --- TypeScript interfaces ---
export interface Product {
  id: string;
  name: string;
  category: string;
  price: number;
  quantity: number;
  expiry_date: string; // ISO date
  supplier_id: string;
}

export interface Sale {
  id: string;
  product_id: string;
  quantity_sold: number;
  total_amount: number;
  customer_id: string;
  timestamp: string; // ISO datetime
}

export interface Customer {
  id: string;
  name: string;
  phone: string;
  address: string;
  membership_tier: "standard" | "silver" | "gold" | "platinum";
}

// --- Zod schemas for validation ---
const productSchema = z.object({
  name: z.string().min(1),
  category: z.string().min(1),
  price: z.number().nonnegative(),
  quantity: z.number().int().nonnegative(),
  expiry_date: z.string().refine((d) => !Number.isNaN(Date.parse(d)), "Invalid date"),
  supplier_id: z.string().min(1),
});

const saleSchema = z.object({
  product_id: z.string().min(1),
  quantity_sold: z.number().int().positive(),
  total_amount: z.number().nonnegative(),
  customer_id: z.string().min(1),
  timestamp: z.string().refine((d) => !Number.isNaN(Date.parse(d)), "Invalid timestamp"),
});

const customerSchema = z.object({
  name: z.string().min(1),
  phone: z.string().min(5),
  address: z.string().min(5),
  membership_tier: z.enum(["standard", "silver", "gold", "platinum"]),
});

interface NotionPageProperties {
  [key: string]: any;
}

function mapPropertiesToProduct(id: string, properties: any): Product {
  return {
    id,
    name: properties.Name?.title?.[0]?.plain_text ?? "",
    category: properties.Category?.select?.name ?? "",
    price: Number(properties.Price?.number ?? 0),
    quantity: Number(properties.Quantity?.number ?? 0),
    expiry_date: properties.ExpiryDate?.date?.start ?? "",
    supplier_id: properties.SupplierId?.rich_text?.[0]?.plain_text ?? "",
  };
}

function mapPropertiesToSale(id: string, properties: any): Sale {
  return {
    id,
    product_id: properties.ProductId?.rich_text?.[0]?.plain_text ?? "",
    quantity_sold: Number(properties.QuantitySold?.number ?? 0),
    total_amount: Number(properties.TotalAmount?.number ?? 0),
    customer_id: properties.CustomerId?.rich_text?.[0]?.plain_text ?? "",
    timestamp: properties.Timestamp?.date?.start ?? "",
  };
}

function mapPropertiesToCustomer(id: string, properties: any): Customer {
  return {
    id,
    name: properties.Name?.title?.[0]?.plain_text ?? "",
    phone: properties.Phone?.phone_number ?? "",
    address: properties.Address?.rich_text?.[0]?.plain_text ?? "",
    membership_tier: (properties.MembershipTier?.select?.name ?? "standard") as Customer["membership_tier"],
  };
}

export class PharmacyNotionClient {
  private notion: Client;
  private productsDbId: string;
  private salesDbId: string;
  private customersDbId: string;

  constructor() {
    const notionApiKey = process.env.NOTION_API_KEY;
    if (!notionApiKey) {
      throw new Error("NOTION_API_KEY is required in environment");
    }

    this.productsDbId = process.env.NOTION_PRODUCTS_DB_ID || "";
    this.salesDbId = process.env.NOTION_SALES_DB_ID || "";
    this.customersDbId = process.env.NOTION_CUSTOMERS_DB_ID || "";

    if (!this.productsDbId || !this.salesDbId || !this.customersDbId) {
      throw new Error("NOTION_PRODUCTS_DB_ID, NOTION_SALES_DB_ID, and NOTION_CUSTOMERS_DB_ID are all required.");
    }

    this.notion = new Client({ auth: notionApiKey });
  }

  // ------------- PRODUCTS -------------
  async createProduct(input: Omit<Product, "id">): Promise<Product> {
    const data = productSchema.parse(input);

    const response = await this.notion.pages.create({
      parent: { database_id: this.productsDbId },
      properties: {
        Name: { title: [{ text: { content: data.name } }] },
        Category: { select: { name: data.category } },
        Price: { number: data.price },
        Quantity: { number: data.quantity },
        ExpiryDate: { date: { start: data.expiry_date } },
        SupplierId: { rich_text: [{ text: { content: data.supplier_id } }] },
      },
    });

    if (!isFullPage(response)) {
      throw new Error("Invalid response from Notion when creating product page");
    }

    return mapPropertiesToProduct(response.id, response.properties);
  }

  async getProduct(id: string): Promise<Product> {
    const response = await this.notion.pages.retrieve({ page_id: id });
    if (!isFullPage(response)) throw new Error("Product not found");
    return mapPropertiesToProduct(response.id, response.properties);
  }

  async updateProduct(id: string, updates: Partial<Omit<Product, "id">>): Promise<Product> {
    productSchema.partial().parse(updates);

    const properties: NotionPageProperties = {};

    if (updates.name !== undefined) {
      properties.Name = { title: [{ text: { content: updates.name } }] };
    }
    if (updates.category !== undefined) {
      properties.Category = { select: { name: updates.category } };
    }
    if (updates.price !== undefined) {
      properties.Price = { number: updates.price };
    }
    if (updates.quantity !== undefined) {
      properties.Quantity = { number: updates.quantity };
    }
    if (updates.expiry_date !== undefined) {
      properties.ExpiryDate = { date: { start: updates.expiry_date } };
    }
    if (updates.supplier_id !== undefined) {
      properties.SupplierId = { rich_text: [{ text: { content: updates.supplier_id } }] };
    }

    const response = await this.notion.pages.update({ page_id: id, properties });
    if (!isFullPage(response)) throw new Error("Error updating product");
    return mapPropertiesToProduct(response.id, response.properties);
  }

  async deleteProduct(id: string): Promise<void> {
    await this.notion.pages.update({ page_id: id, archived: true });
  }

  async listProducts(): Promise<Product[]> {
    const response = await this.notion.databases.query({ database_id: this.productsDbId });
    return response.results
      .filter(isFullPage)
      .map((page) => mapPropertiesToProduct(page.id, page.properties));
  }

  // ------------- SALES -------------
  async createSale(input: Omit<Sale, "id">): Promise<Sale> {
    const data = saleSchema.parse(input);

    const response = await this.notion.pages.create({
      parent: { database_id: this.salesDbId },
      properties: {
        ProductId: { rich_text: [{ text: { content: data.product_id } }] },
        QuantitySold: { number: data.quantity_sold },
        TotalAmount: { number: data.total_amount },
        CustomerId: { rich_text: [{ text: { content: data.customer_id } }] },
        Timestamp: { date: { start: data.timestamp } },
      },
    });

    if (!isFullPage(response)) throw new Error("Invalid response from Notion when creating sale page");
    return mapPropertiesToSale(response.id, response.properties);
  }

  async getSale(id: string): Promise<Sale> {
    const response = await this.notion.pages.retrieve({ page_id: id });
    if (!isFullPage(response)) throw new Error("Sale not found");
    return mapPropertiesToSale(response.id, response.properties);
  }

  async updateSale(id: string, updates: Partial<Omit<Sale, "id">>): Promise<Sale> {
    saleSchema.partial().parse(updates);

    const properties: NotionPageProperties = {};

    if (updates.product_id !== undefined) {
      properties.ProductId = { rich_text: [{ text: { content: updates.product_id } }] };
    }
    if (updates.quantity_sold !== undefined) {
      properties.QuantitySold = { number: updates.quantity_sold };
    }
    if (updates.total_amount !== undefined) {
      properties.TotalAmount = { number: updates.total_amount };
    }
    if (updates.customer_id !== undefined) {
      properties.CustomerId = { rich_text: [{ text: { content: updates.customer_id } }] };
    }
    if (updates.timestamp !== undefined) {
      properties.Timestamp = { date: { start: updates.timestamp } };
    }

    const response = await this.notion.pages.update({ page_id: id, properties });
    if (!isFullPage(response)) throw new Error("Error updating sale");
    return mapPropertiesToSale(response.id, response.properties);
  }

  async deleteSale(id: string): Promise<void> {
    await this.notion.pages.update({ page_id: id, archived: true });
  }

  async listSales(): Promise<Sale[]> {
    const response = await this.notion.databases.query({ database_id: this.salesDbId });
    return response.results
      .filter(isFullPage)
      .map((page) => mapPropertiesToSale(page.id, page.properties));
  }

  // ------------- CUSTOMERS -------------
  async createCustomer(input: Omit<Customer, "id">): Promise<Customer> {
    const data = customerSchema.parse(input);

    const response = await this.notion.pages.create({
      parent: { database_id: this.customersDbId },
      properties: {
        Name: { title: [{ text: { content: data.name } }] },
        Phone: { phone_number: data.phone },
        Address: { rich_text: [{ text: { content: data.address } }] },
        MembershipTier: { select: { name: data.membership_tier } },
      },
    });

    if (!isFullPage(response)) throw new Error("Invalid response from Notion when creating customer page");
    return mapPropertiesToCustomer(response.id, response.properties);
  }

  async getCustomer(id: string): Promise<Customer> {
    const response = await this.notion.pages.retrieve({ page_id: id });
    if (!isFullPage(response)) throw new Error("Customer not found");
    return mapPropertiesToCustomer(response.id, response.properties);
  }

  async updateCustomer(id: string, updates: Partial<Omit<Customer, "id">>): Promise<Customer> {
    customerSchema.partial().parse(updates);

    const properties: NotionPageProperties = {};

    if (updates.name !== undefined) {
      properties.Name = { title: [{ text: { content: updates.name } }] };
    }
    if (updates.phone !== undefined) {
      properties.Phone = { phone_number: updates.phone };
    }
    if (updates.address !== undefined) {
      properties.Address = { rich_text: [{ text: { content: updates.address } }] };
    }
    if (updates.membership_tier !== undefined) {
      properties.MembershipTier = { select: { name: updates.membership_tier } };
    }

    const response = await this.notion.pages.update({ page_id: id, properties });
    if (!isFullPage(response)) throw new Error("Error updating customer");
    return mapPropertiesToCustomer(response.id, response.properties);
  }

  async deleteCustomer(id: string): Promise<void> {
    await this.notion.pages.update({ page_id: id, archived: true });
  }

  async listCustomers(): Promise<Customer[]> {
    const response = await this.notion.databases.query({ database_id: this.customersDbId });
    return response.results
      .filter(isFullPage)
      .map((page) => mapPropertiesToCustomer(page.id, page.properties));
  }

  // ------------- Generic query helper with pagination (optional) -------------
  async queryDatabase(databaseId: string, filter?: any, sorts?: any[]): Promise<any[]> {
    const results: any[] = [];
    let startCursor: string | undefined;

    do {
      const response = await this.notion.databases.query({
        database_id: databaseId,
        filter,
        sorts,
        start_cursor: startCursor,
      });
      results.push(...response.results);
      startCursor = response.has_more ? response.next_cursor : undefined;
    } while (startCursor);

    return results;
  }
}
