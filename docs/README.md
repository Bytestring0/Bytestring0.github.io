# mizuki 维护说明

启动、写作、构建和测试见[项目首页](../README.md)。默认使用仓库中的 `src/content/posts/`，不需要迁移内容。部署配置以 [GitHub Actions](../.github/workflows/deploy.yml) 和 [Vercel 配置](../vercel.json) 为准。

如果需要独立的内容仓库，可参考以下资料。操作前备份笔记和附件；同步脚本可能替换 `src/content/posts`、`src/content/spec`、`src/data` 和 `public/images`。

- [内容分离](CONTENT_SEPARATION.md)
- [内容仓库](CONTENT_REPOSITORY.md)
- [迁移指南](MIGRATION_GUIDE.md)
- [自动触发构建](AUTO_BUILD_TRIGGER.md)
- [部署参考](DEPLOYMENT.md)
