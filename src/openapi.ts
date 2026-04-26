export const openapiSpec = {
  openapi: "3.0.3",
  info: {
    title: "Category Management API",
    version: "1.0.0",
    description:
      "REST API for nested categories with cascade deactivation and Redis caching.",
  },
  servers: [{ url: "http://localhost:4000/api/v1" }],
  components: {
    schemas: {
      Category: {
        type: "object",
        properties: {
          id: { type: "string", example: "64a1b2c3d4e5f6789abc1234" },
          name: { type: "string", example: "Electronics" },
          parentId: { type: "string", nullable: true, example: null },
          isActive: { type: "boolean", example: true },
          level: { type: "integer", example: 1 },
          ancestors: { type: "array", items: { type: "string" } },
          createdAt: { type: "string", format: "date-time" },
          updatedAt: { type: "string", format: "date-time" },
        },
      },
      CategoryWithBreadcrumb: {
        allOf: [
          { $ref: "#/components/schemas/Category" },
          {
            type: "object",
            properties: {
              breadcrumb: {
                type: "array",
                items: {
                  type: "object",
                  properties: {
                    id: { type: "string" },
                    name: { type: "string" },
                    level: { type: "integer" },
                  },
                },
              },
              parent: {
                type: "object",
                nullable: true,
                properties: {
                  id: { type: "string" },
                  name: { type: "string" },
                },
              },
            },
          },
        ],
      },
      Error: {
        type: "object",
        properties: {
          success: { type: "boolean", example: false },
          error: { type: "string", example: "Maximum nesting depth of 4 levels exceeded" },
        },
      },
    },
  },
  paths: {
    "/categories": {
      post: {
        summary: "Create a category",
        tags: ["Categories"],
        requestBody: {
          required: true,
          content: {
            "application/json": {
              schema: {
                type: "object",
                required: ["name"],
                properties: {
                  name: { type: "string", example: "Electronics" },
                  parentId: { type: "string", nullable: true, example: null },
                },
              },
            },
          },
        },
        responses: {
          201: {
            description: "Created",
            content: {
              "application/json": {
                schema: {
                  type: "object",
                  properties: {
                    success: { type: "boolean" },
                    data: { $ref: "#/components/schemas/Category" },
                  },
                },
              },
            },
          },
          400: { description: "Validation error", content: { "application/json": { schema: { $ref: "#/components/schemas/Error" } } } },
          409: { description: "Duplicate name", content: { "application/json": { schema: { $ref: "#/components/schemas/Error" } } } },
        },
      },
      get: {
        summary: "Get full nested tree",
        tags: ["Categories"],
        responses: {
          200: { description: "Tree" },
        },
      },
    },
    "/categories/search": {
      get: {
        summary: "Search by name (returns breadcrumb per match)",
        tags: ["Categories"],
        parameters: [
          {
            name: "q",
            in: "query",
            required: true,
            schema: { type: "string" },
            example: "smart",
          },
        ],
        responses: { 200: { description: "Matches" } },
      },
    },
    "/categories/{id}": {
      get: {
        summary: "Get one category with breadcrumb",
        tags: ["Categories"],
        parameters: [
          { name: "id", in: "path", required: true, schema: { type: "string" } },
        ],
        responses: {
          200: {
            description: "Category with breadcrumb",
            content: {
              "application/json": {
                schema: {
                  type: "object",
                  properties: {
                    success: { type: "boolean" },
                    data: { $ref: "#/components/schemas/CategoryWithBreadcrumb" },
                  },
                },
              },
            },
          },
          404: { description: "Not found" },
        },
      },
      put: {
        summary: "Update name and/or move to a new parent",
        tags: ["Categories"],
        parameters: [
          { name: "id", in: "path", required: true, schema: { type: "string" } },
        ],
        requestBody: {
          required: true,
          content: {
            "application/json": {
              schema: {
                type: "object",
                properties: {
                  name: { type: "string" },
                  parentId: { type: "string", nullable: true },
                },
              },
            },
          },
        },
        responses: { 200: { description: "Updated" } },
      },
      delete: {
        summary: "Delete (only if no children)",
        tags: ["Categories"],
        parameters: [
          { name: "id", in: "path", required: true, schema: { type: "string" } },
        ],
        responses: { 200: { description: "Deleted" }, 409: { description: "Has children" } },
      },
    },
    "/categories/{id}/deactivate": {
      patch: {
        summary: "Deactivate + cascade to all descendants",
        tags: ["Categories"],
        parameters: [
          { name: "id", in: "path", required: true, schema: { type: "string" } },
        ],
        responses: { 200: { description: "Deactivated count returned" } },
      },
    },
    "/categories/{id}/activate": {
      patch: {
        summary: "Activate (blocked if any ancestor is inactive)",
        tags: ["Categories"],
        parameters: [
          { name: "id", in: "path", required: true, schema: { type: "string" } },
        ],
        responses: {
          200: { description: "Activated" },
          409: { description: "Ancestor inactive" },
        },
      },
    },
  },
};
